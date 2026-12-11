package board

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/redis/go-redis/v9"
)

// Store keeps one board in Redis. Every key carries the board's id as a hash tag, b:{id}:…, so that a board's
// keys stay together under Redis Cluster (the paint script touches several at once) and no two boards share a
// key. For a chunk "cx:cy", one fixed-width record per pixel at its offset (missing or short = zero: white,
// never changed), integers big-endian:
//
//	b:{id}:chunk:cx:cy    1 byte: colour index (65,536 bytes when full)
//	b:{id}:count:cx:cy    4 bytes: colour change count (256 KB)
//	b:{id}:time:cx:cy     8 bytes: time of the last change, Unix ms (512 KB)
//	b:{id}:painter:cx:cy  16 bytes: user id of the last painter, zero-padded; all zero if anonymous (1 MB)
//
// so a full chunk takes under 2 MB, and the stats read the counts as one string instead of a hash field each.
// For the whole board:
//
//	b:{id}:stats:hourly    hash, "{Unix hour}" = paints during that hour (counted since this key exists)
//	b:{id}:visitors:{day}  HyperLogLog of the visitors of that UTC day (~1 % error, 12 KB a day, kept)
//	b:{id}:journal         stream of every paint and fill, without user id (see ArchiveJournal)
//	b:{id}:reports         hash of the pending reports (see AddReport)
//
// Keys are built here only: a Store cannot reach another board's keys.
type Store struct {
	rdb  redis.UniversalClient
	id   string
	size Size
}

// NewStore keeps the board `id` of that size in the given Redis.
func NewStore(rdb redis.UniversalClient, id string, size Size) *Store {
	return &Store{rdb, id, size}
}

// ID is the board's id.
func (s *Store) ID() string { return s.id }

// Size is the board's size.
func (s *Store) Size() Size { return s.size }

// Prefix is the start of every key of board id.
func Prefix(id string) string { return "b:{" + id + "}:" }

// key is one of the board's keys.
func (s *Store) key(name string) string { return Prefix(s.id) + name }

// Record widths, in bytes.
const (
	countLen   = 4
	timeLen    = 8
	PainterLen = 16 // the longest user id a paint can record: account ids are 8 random bytes in hex
)

// Info is a pixel's state. LastChange is nil if its colour never changed; User is the id of its
// last painter, "" if anonymous.
type Info struct {
	X          int    `json:"x"`
	Y          int    `json:"y"`
	C          int    `json:"c"`
	Changes    int64  `json:"changes"`
	LastChange *int64 `json:"lastChange"`
	User       string `json:"-"`
}

// Big-endian helpers for the scripts (Lua 5.1 numbers are doubles: exact up to 2^53, times included).
const luaBytes = `
local function be(n, w)
  local s = ''
  for _ = 1, w do s = string.char(n % 256) .. s; n = math.floor(n / 256) end
  return s
end
local function num(s)
  local n = 0
  for i = 1, #s do n = n * 256 + s:byte(i) end
  return n
end
`

// Atomic paint: writes the byte, bumps the count, timestamps the change and records the painter.
// Every paint counts, same colour included: repainting a pixel is a deliberate (and paid) move.
// No per-pixel history: moderation paints over. The journal gets the change, without the user.
// KEYS: chunk, count, time, painter, stats:hourly, journal.
// ARGV: offset, colour, now, hour, padded painter, journal entry.
// ponytail: stats:hourly keeps one field per hour forever (~9k a year, a few hundred KB).
var paintScript = redis.NewScript(luaBytes + `
local off = tonumber(ARGV[1])
redis.call('SETRANGE', KEYS[1], off, string.char(tonumber(ARGV[2])))
local n = num(redis.call('GETRANGE', KEYS[2], off * 4, off * 4 + 3)) + 1
redis.call('SETRANGE', KEYS[2], off * 4, be(n, 4))
redis.call('SETRANGE', KEYS[3], off * 8, be(tonumber(ARGV[3]), 8))
redis.call('SETRANGE', KEYS[4], off * 16, ARGV[5])
redis.call('HINCRBY', KEYS[5], ARGV[4], 1)
redis.call('XADD', KEYS[6], '*', 'p', ARGV[6])
return 1
`)

const (
	hourMs = 3_600_000
	// ponytail: "today" is the UTC day (it starts at 1 or 2 am in France); a local day would need
	// the visitor's time zone in the key.
	dayMs = 86_400_000
)

// Visit counts a visitor (an account or an IP) for the UTC day of `at` (Unix ms). A HyperLogLog keeps
// no visitor, only an estimate of how many there were.
func (s *Store) Visit(ctx context.Context, who string, at int64) error {
	return s.rdb.PFAdd(ctx, s.key("visitors:"+strconv.FormatInt(at/dayMs, 10)), who).Err()
}

// chunkKeys are the keys of a chunk: colours, counts, times, painters.
func (s *Store) chunkKeys(id string) []string {
	return []string{s.key("chunk:" + id), s.key("count:" + id), s.key("time:" + id), s.key("painter:" + id)}
}

// Paint sets a pixel at time `at` (Unix ms) for a user ("" if anonymous, at most PainterLen bytes).
func (s *Store) Paint(ctx context.Context, pixel Pixel, paintedAt int64, user string) error {
	if len(user) > PainterLen {
		return fmt.Errorf("user id %q: longer than %d bytes", user, PainterLen)
	}
	id, off := Locate(pixel.X, pixel.Y)
	keys := append(s.chunkKeys(id), s.key("stats:hourly"), s.key(journalKey))
	padded := user + strings.Repeat("\x00", PainterLen-len(user))
	entry := fmt.Sprintf("%d,%d,%d", pixel.X, pixel.Y, pixel.C)
	return paintScript.Run(ctx, s.rdb, keys, off, pixel.C, paintedAt, paintedAt/hourMs, padded, entry).Err()
}

// KEYS: chunk, count, time, painter. ARGV: colour, then one (offset, width) pair per row segment.
var fillScript = redis.NewScript(`
local c = string.char(tonumber(ARGV[1]))
for i = 2, #ARGV, 2 do
  local off, w = tonumber(ARGV[i]), tonumber(ARGV[i + 1])
  redis.call('SETRANGE', KEYS[1], off, string.rep(c, w))
  redis.call('SETRANGE', KEYS[2], off * 4, string.rep('\0', 4 * w))
  redis.call('SETRANGE', KEYS[3], off * 8, string.rep('\0', 8 * w))
  redis.call('SETRANGE', KEYS[4], off * 16, string.rep('\0', 16 * w))
end
return 1
`)

// Fill paints the rectangle [x0, x1] × [y0, y1] (inside the board) in colour c and erases its pixels'
// history (counts, so the heatmap; time; painter): a moderation tool, nothing of what was there shows.
func (s *Store) Fill(ctx context.Context, x0, y0, x1, y1, c int) error {
	segs := map[string][]any{} // chunk id → offset, width pairs
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; {
			id, off := Locate(x, y)
			w := min(x1-x+1, ChunkSize-(x&(ChunkSize-1))) // up to the end of the row or of the chunk
			segs[id] = append(segs[id], off, w)
			x += w
		}
	}
	for id, pairs := range segs {
		args := append([]any{c}, pairs...)
		if err := fillScript.Run(ctx, s.rdb, s.chunkKeys(id), args...).Err(); err != nil {
			return err
		}
	}
	entry := fmt.Sprintf("%d,%d,%d,%d,%d", x0, y0, x1, y1, c)
	return s.rdb.XAdd(ctx, &redis.XAddArgs{Stream: s.key(journalKey), Values: []string{"p", entry}}).Err()
}

// Chunk returns a chunk's raw bytes; empty if it was never painted.
func (s *Store) Chunk(ctx context.Context, cx, cy int) ([]byte, error) {
	data, err := s.rdb.Get(ctx, s.key("chunk:"+ChunkID(cx, cy))).Bytes()
	if errors.Is(err, redis.Nil) {
		return nil, nil
	}
	return data, err
}

// Info reads a pixel's colour and history.
func (s *Store) Info(ctx context.Context, x, y int) (Info, error) {
	id, off := Locate(x, y)
	keys := s.chunkKeys(id)
	pipe := s.rdb.Pipeline()
	color := pipe.GetRange(ctx, keys[0], off, off)
	count := pipe.GetRange(ctx, keys[1], off*countLen, off*countLen+countLen-1)
	last := pipe.GetRange(ctx, keys[2], off*timeLen, off*timeLen+timeLen-1)
	painter := pipe.GetRange(ctx, keys[3], off*PainterLen, off*PainterLen+PainterLen-1)
	if _, err := pipe.Exec(ctx); err != nil {
		return Info{}, err
	}
	info := Info{X: x, Y: y, User: strings.TrimRight(painter.Val(), "\x00")}
	if v := color.Val(); len(v) == 1 {
		info.C = int(v[0])
	}
	if v := count.Val(); len(v) == countLen {
		info.Changes = int64(binary.BigEndian.Uint32([]byte(v)))
	}
	if v := last.Val(); len(v) == timeLen {
		if t := int64(binary.BigEndian.Uint64([]byte(v))); t != 0 { //nolint:gosec // G115: Unix ms, far below 2^63
			info.LastChange = &t
		}
	}
	return info, nil
}

// counts decodes a count string: offset i's change count is counts[i].
func counts(data string) []int64 {
	out := make([]int64, len(data)/countLen)
	for i := range out {
		out[i] = int64(binary.BigEndian.Uint32([]byte(data[i*countLen : (i+1)*countLen])))
	}
	return out
}

// Heat returns a chunk's change counts, one byte per pixel (capped at 255); empty if no pixel of
// the chunk was ever painted.
func (s *Store) Heat(ctx context.Context, cx, cy int) ([]byte, error) {
	data, err := s.rdb.Get(ctx, s.key("count:"+ChunkID(cx, cy))).Result()
	if errors.Is(err, redis.Nil) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	heat := make([]byte, ChunkSize*ChunkSize)
	for off, n := range counts(data) {
		heat[off] = byte(max(0, min(n, 255)))
	}
	return heat, nil
}
