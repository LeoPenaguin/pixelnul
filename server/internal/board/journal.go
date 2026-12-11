package board

import (
	"bytes"
	"compress/gzip"
	"context"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// The journal replays the board (time-lapses): every change in order, and nothing about who made it.
// In Redis, the stream b:{id}:journal: entry id = Redis time in ms, field "p" = "x,y,c" for a paint,
// "x0,y0,x1,y1,c" for a fill. Whole UTC days then move to files, one line per change, time first:
// "ms,x,y,c" or "ms,x0,y0,x1,y1,c".
const journalKey = "journal"

// A day is archived this long after it ends, so a change Redis timestamped just before midnight cannot
// arrive after its day was written, even if the clocks of Go and Redis differ a little.
const journalMargin = 10 * 60 * 1000 // ms

// ArchiveJournal writes every UTC day of the journal that ended before `now` (Unix ms) to
// dir/{board id}/YYYY-MM-DD.csv.gz, then removes those days from Redis. A day still in Redis is written whole again
// (after a crash between the two steps), so calling it again is harmless.
// ponytail: reads all the archivable entries at once (~100 bytes each in memory: 1M paints, 100 MB);
// page with XRANGE COUNT if a busy board stays unarchived for days.
func (s *Store) ArchiveJournal(ctx context.Context, dir string, now int64) error {
	cutoff := (now - journalMargin) / dayMs * dayMs
	entries, err := s.rdb.XRange(ctx, s.key(journalKey), "-", strconv.FormatInt(cutoff-1, 10)).Result()
	if err != nil || len(entries) == 0 {
		return err
	}
	dir = filepath.Join(dir, s.id)
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return err
	}
	days := map[int64][]byte{}
	for _, e := range entries {
		ms, _, _ := strings.Cut(e.ID, "-")
		t, _ := strconv.ParseInt(ms, 10, 64)
		p, _ := e.Values["p"].(string)
		days[t/dayMs] = append(days[t/dayMs], ms+","+p+"\n"...)
	}
	for day, lines := range days {
		name := time.UnixMilli(day*dayMs).UTC().Format(time.DateOnly) + ".csv.gz"
		if err := writeGzip(filepath.Join(dir, name), lines); err != nil {
			return err
		}
	}
	return s.rdb.XTrimMinID(ctx, s.key(journalKey), strconv.FormatInt(cutoff, 10)).Err()
}

// writeGzip replaces path with the compressed data, through a temporary file: never a half-written archive.
func writeGzip(path string, data []byte) error {
	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	_, _ = zw.Write(data) // into memory: cannot fail
	_ = zw.Close()
	if err := os.WriteFile(path+".tmp", buf.Bytes(), 0o600); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}
