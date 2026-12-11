package board

import (
	"context"
	"errors"
	"strconv"

	"github.com/redis/go-redis/v9"
)

// Hot is the most changed pixel.
type Hot struct {
	X       int   `json:"x"`
	Y       int   `json:"y"`
	Changes int64 `json:"changes"`
	C       int   `json:"c"` // its colour now
}

// Stats sums up the board.
type Stats struct {
	Placed  int64   `json:"placed"`  // paints since the beginning, repaints included
	Painted int     `json:"painted"` // pixels painted at least once
	Pixels  int     `json:"pixels"`  // pixels on the board
	Hottest *Hot    `json:"hottest"` // nil while nothing is painted
	Colors  []int   `json:"colors"`  // pixels of each palette colour on the board (index 0 = white, unpainted included)
	Hours   []int64 `json:"hours"`   // paints during each of the last 24 hours, oldest first, current hour last
	// Visitors today (UTC): signed-in accounts and anonymous IPs, estimated.
	Visitors int64 `json:"visitors"`
}

// Stats reads the whole board. Pixels outside it (left by a former, larger size) are ignored.
// ponytail: reads every chunk's colours and counts (~2.5 MB for 640 × 360); callers cache it. A much
// bigger world would need running totals kept by the paint script.
func (s *Store) Stats(ctx context.Context, now int64) (Stats, error) {
	type chunk struct {
		cx, cy int
		data   *redis.StringCmd
		counts *redis.StringCmd
	}
	var chunks []chunk
	pipe := s.rdb.Pipeline()
	s.size.chunks(func(cx, cy int) {
		id := ChunkID(cx, cy)
		chunks = append(chunks, chunk{cx, cy, pipe.Get(ctx, s.key("chunk:"+id)), pipe.Get(ctx, s.key("count:"+id))})
	})
	hour := now / hourMs
	fields := make([]string, 24)
	for i := range fields {
		fields[i] = strconv.FormatInt(hour-23+int64(i), 10)
	}
	hours := pipe.HMGet(ctx, s.key("stats:hourly"), fields...)
	day := strconv.FormatInt(now/dayMs, 10)
	visitors := pipe.PFCount(ctx, s.key("visitors:"+day))
	if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
		return Stats{}, err
	}

	stats := Stats{Pixels: s.size.Width * s.size.Height, Colors: make([]int, len(Palette)), Hours: make([]int64, 24), Visitors: visitors.Val()}
	stats.Colors[0] = stats.Pixels // white until counted as another colour
	for _, c := range chunks {
		stats.addColors(s.size, c.cx, c.cy, c.data.Val())
		stats.addCounts(s.size, c.cx, c.cy, c.data.Val(), c.counts.Val())
	}
	for i, v := range hours.Val() {
		if v, ok := v.(string); ok {
			stats.Hours[i], _ = strconv.ParseInt(v, 10, 64)
		}
	}
	return stats, nil
}

// addColors counts the colours of a chunk's pixels on the board.
func (st *Stats) addColors(size Size, cx, cy int, data string) {
	for off, b := range []byte(data) {
		if _, _, ok := size.chunkPixel(cx, cy, off); ok && b != 0 && int(b) < len(Palette) {
			st.Colors[b]++
			st.Colors[0]--
		}
	}
}

// addCounts adds a chunk's change counts, and finds the most changed pixel.
func (st *Stats) addCounts(size Size, cx, cy int, data, countData string) {
	for off, changes := range counts(countData) {
		x, y, ok := size.chunkPixel(cx, cy, off)
		if !ok || changes == 0 {
			continue
		}
		st.Placed += changes
		st.Painted++
		// Ties: the topmost, then leftmost pixel, so the answer does not depend on map order.
		if h := st.Hottest; h == nil || changes > h.Changes || changes == h.Changes && (y < h.Y || y == h.Y && x < h.X) {
			st.Hottest = &Hot{x, y, changes, 0}
			if off < len(data) { // a count without its colour byte would be corruption: left white
				st.Hottest.C = int(data[off])
			}
		}
	}
}
