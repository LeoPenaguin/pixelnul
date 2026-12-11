package board

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func TestBoardsDoNotShareKeys(t *testing.T) {
	mini := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mini.Addr()})
	ctx := context.Background()
	one, other := NewStore(rdb, "one", Sizes["S"]), NewStore(rdb, "other", Sizes["S"])
	_ = one.Paint(ctx, Pixel{1, 1, 3}, 1, "u1")
	if info, _ := other.Info(ctx, 1, 1); info.C != 0 || info.Changes != 0 {
		t.Errorf("the other board sees %+v; want nothing", info)
	}
	if one.ID() != "one" || one.Size() != Sizes["S"] {
		t.Errorf("store = %s, %v", one.ID(), one.Size())
	}
}

// cancelOnRename cancels the context just before a RENAMENX, so that the SCAN before it works and the rename fails.
type cancelOnRename struct{ cancel context.CancelFunc }

func (cancelOnRename) DialHook(next redis.DialHook) redis.DialHook { return next }

func (h cancelOnRename) ProcessHook(next redis.ProcessHook) redis.ProcessHook {
	return func(ctx context.Context, cmd redis.Cmder) error {
		if cmd.Name() == "renamenx" {
			h.cancel()
			return ctx.Err()
		}
		return next(ctx, cmd)
	}
}

func (cancelOnRename) ProcessPipelineHook(next redis.ProcessPipelineHook) redis.ProcessPipelineHook {
	return next
}

func TestMigrateMainPrefixesTheOldKeys(t *testing.T) {
	mini := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mini.Addr(), MaxRetries: -1})
	ctx := context.Background()
	_ = mini.Set("chunk:0:0", "\x03")
	_ = mini.Set("count:0:0", "\x00\x00\x00\x01")
	mini.HSet("stats:hourly", "1", "4")
	_, _ = mini.XAdd("journal", "1-0", []string{"p", "0,0,3"})
	mini.HSet("reports", "r", "{}")
	_ = mini.Set("visitors:1", "x")
	_ = mini.Set("user:abc", "an account: not the board's")
	_ = mini.Set(Prefix(Main)+"time:0:0", "already there")
	_ = mini.Set("time:0:0", "older")
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "2026-12-05.csv.gz"), []byte("day"), 0o600)
	_ = os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("other"), 0o600)
	_ = os.Mkdir(filepath.Join(dir, "other"), 0o750)

	if err := MigrateMain(ctx, rdb, dir); err != nil {
		t.Fatal(err)
	}
	store := NewStore(rdb, Main, Sizes["L"])
	if info, _ := store.Info(ctx, 0, 0); info.C != 3 || info.Changes != 1 {
		t.Errorf("pixel after migration = %+v", info)
	}
	for _, name := range []string{"stats:hourly", "journal", "reports", "visitors:1"} {
		if !mini.Exists(Prefix(Main) + name) {
			t.Errorf("%s not moved", name)
		}
	}
	if got, _ := mini.Get(Prefix(Main) + "time:0:0"); got != "already there" || !mini.Exists("time:0:0") {
		t.Error("a key already under the prefix must not be overwritten")
	}
	if !mini.Exists("user:abc") {
		t.Error("account keys must stay")
	}
	if _, err := os.Stat(filepath.Join(dir, Main, "2026-12-05.csv.gz")); err != nil {
		t.Error("day file not moved:", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "notes.txt")); err != nil {
		t.Error("other files stay:", err)
	}
	if err := MigrateMain(ctx, rdb, dir); err != nil {
		t.Errorf("second run: %v; want nothing to do", err)
	}
	if err := MigrateMain(ctx, rdb, filepath.Join(dir, "missing")); err != nil {
		t.Errorf("no journal dir yet: %v", err)
	}
}

func TestMigrateMainErrors(t *testing.T) {
	mini := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mini.Addr(), MaxRetries: -1})
	dir := t.TempDir()
	file := filepath.Join(dir, "file")
	_ = os.WriteFile(file, nil, 0o600)
	if err := MigrateMain(context.Background(), rdb, file); err == nil {
		t.Error("journal dir is a file: want an error")
	}
	_ = os.WriteFile(filepath.Join(dir, "2026-12-05.csv.gz"), nil, 0o600)
	_ = os.WriteFile(filepath.Join(dir, Main), nil, 0o600) // dir/main cannot be a directory
	if err := MigrateMain(context.Background(), rdb, dir); err == nil {
		t.Error("cannot make dir/main: want an error")
	}
	_ = os.Remove(filepath.Join(dir, Main))
	_ = os.MkdirAll(filepath.Join(dir, Main, "2026-12-05.csv.gz", "x"), 0o750) // a full directory in the way
	if err := MigrateMain(context.Background(), rdb, dir); err == nil {
		t.Error("cannot move the file: want an error")
	}

	_ = mini.Set("chunk:0:0", "\x03")
	ctx, cancel := context.WithCancel(context.Background())
	rdb.AddHook(cancelOnRename{cancel})
	if err := MigrateMain(ctx, rdb, t.TempDir()); err == nil {
		t.Error("a failed rename must be returned")
	}
	mini.Close()
	if err := MigrateMain(context.Background(), rdb, t.TempDir()); err == nil {
		t.Error("Redis down: want an error")
	}
}
