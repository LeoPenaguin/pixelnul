package board

import (
	"compress/gzip"
	"context"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// journal reads the journal left in Redis, as archive lines.
func journal(t *testing.T, s *Store) []string {
	t.Helper()
	entries, err := s.rdb.XRange(context.Background(), key(journalKey), "-", "+").Result()
	if err != nil {
		t.Fatal(err)
	}
	lines := make([]string, 0, len(entries))
	for _, e := range entries {
		lines = append(lines, e.Values["p"].(string))
	}
	return lines
}

// gunzip reads an archive file.
func gunzip(t *testing.T, path string) string {
	t.Helper()
	f, err := os.Open(path) //nolint:gosec // G304: a test file
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	zr, err := gzip.NewReader(f)
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(zr)
	return string(data)
}

func TestJournalRecordsPaintsAndFillsWithoutUser(t *testing.T) {
	s, _ := newTestStore(t)
	ctx := context.Background()
	_ = s.Paint(ctx, Pixel{-3, 4, 9}, 1, "u:1")
	_ = s.Fill(ctx, -2, -1, 1, 0, 5)
	_ = s.Paint(ctx, Pixel{7, 0, 2}, 2, "")
	if got := journal(t, s); len(got) != 3 || got[0] != "-3,4,9" || got[1] != "-2,-1,1,0,5" || got[2] != "7,0,2" {
		t.Errorf("journal = %q", got)
	}
}

func TestArchiveJournalMovesFinishedDaysToFiles(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	dir := filepath.Join(t.TempDir(), "journal")
	day1 := time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC)
	day2, day3 := day1.AddDate(0, 0, 1), day1.AddDate(0, 0, 2)
	record := func(tm time.Time, x int) {
		t.Helper()
		mini.SetTime(tm)
		if err := store.Paint(ctx, Pixel{x, 0, 1}, tm.UnixMilli(), ""); err != nil {
			t.Fatal(err)
		}
	}
	record(day1.Add(time.Hour), 1)
	record(day2.Add(-time.Millisecond), 2) // just before midnight
	record(day2.Add(time.Second), 3)
	record(day3.Add(time.Hour), 4)

	// 5 minutes after midnight: within the margin, day 2 is not over yet for the archive.
	if err := store.ArchiveJournal(ctx, dir, day3.Add(5*time.Minute).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	want1 := "1796432400000,1,0,1\n1796515199999,2,0,1\n"
	if got := gunzip(t, filepath.Join(dir, Main, "2026-12-05.csv.gz")); got != want1 {
		t.Errorf("day 1 = %q; want %q", got, want1)
	}
	if got := journal(t, store); len(got) != 2 {
		t.Errorf("left in Redis = %q; want days 2 and 3", got)
	}

	if err := store.ArchiveJournal(ctx, dir, day3.Add(time.Hour).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	if got := gunzip(t, filepath.Join(dir, Main, "2026-12-06.csv.gz")); got != "1796515201000,3,0,1\n" {
		t.Errorf("day 2 = %q", got)
	}
	if got := journal(t, store); len(got) != 1 || got[0] != "4,0,1" {
		t.Errorf("left in Redis = %q; want day 3", got)
	}
	// Nothing finished left: nothing written.
	if err := store.ArchiveJournal(ctx, filepath.Join(dir, "unused"), day3.Add(time.Hour).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "unused")); !os.IsNotExist(err) {
		t.Errorf("unused dir: %v; want none", err)
	}
	if entries, _ := os.ReadDir(filepath.Join(dir, Main)); len(entries) != 2 {
		t.Errorf("archive dir holds %d files; want 2, no temporary file left", len(entries))
	}
}

func TestArchiveJournalKeepsTheDayInRedisOnFailure(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	day := time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)
	mini.SetTime(day)
	_ = store.Paint(ctx, Pixel{1, 0, 1}, day.UnixMilli(), "")
	later := day.AddDate(0, 0, 2).UnixMilli()

	file := filepath.Join(t.TempDir(), "file")
	_ = os.WriteFile(file, nil, 0o600)
	if err := store.ArchiveJournal(ctx, filepath.Join(file, "journal"), later); err == nil {
		t.Error("archive dir under a file: want an error")
	}
	dir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(dir, Main, "2026-12-05.csv.gz.tmp"), 0o750) // the temporary file cannot be written
	if err := store.ArchiveJournal(ctx, dir, later); err == nil {
		t.Error("unwritable archive: want an error")
	}
	if got := journal(t, store); len(got) != 1 {
		t.Errorf("left in Redis = %q; want the day kept", got)
	}
	mini.Close()
	if err := store.ArchiveJournal(ctx, dir, later); err == nil {
		t.Error("Redis down: want an error")
	}
}
