package server

import (
	"bytes"
	"context"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
)

// syncBuffer is a log output read while the server writes to it.
type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

func TestJournalIsArchivedEveryInterval(t *testing.T) {
	day := time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)
	dir := t.TempDir()
	e := newTestEnv(t, &Options{Burst: 1, JournalDir: dir}, func(s *Server) {
		s.archiveEvery = 5 * time.Millisecond
		s.now = func() time.Time { return day.AddDate(0, 0, 1) }
	})
	e.mr.SetTime(day)
	if err := e.main().Paint(context.Background(), board.Pixel{X: 1, C: 1}, day.UnixMilli(), ""); err != nil {
		t.Fatal(err)
	}
	waitFor(t, func() bool {
		_, err := os.Stat(filepath.Join(dir, board.Main, "2026-12-05.csv.gz"))
		return err == nil
	})
}

func TestJournalArchiveFailureIsLogged(t *testing.T) {
	var logs syncBuffer
	log.SetOutput(&logs)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	file := filepath.Join(t.TempDir(), "file")
	_ = os.WriteFile(file, nil, 0o600)
	day := time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)
	e := newTestEnv(t, &Options{Burst: 1, JournalDir: filepath.Join(file, "journal")}, func(s *Server) {
		s.archiveEvery = 5 * time.Millisecond
		s.now = func() time.Time { return day.AddDate(0, 0, 1) }
	})
	e.mr.SetTime(day)
	_ = e.main().Paint(context.Background(), board.Pixel{X: 1, C: 1}, day.UnixMilli(), "")
	waitFor(t, func() bool { return strings.Contains(logs.String(), "archive: journal of main") })
}

// waitFor fails the test if cond is still false after 2 seconds.
func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	for deadline := time.Now().Add(2 * time.Second); !cond(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("timed out")
		}
	}
}
