package server

import (
	"context"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
)

func envOf(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestRunConfigErrors(t *testing.T) {
	mini := miniredis.RunT(t)
	file := filepath.Join(t.TempDir(), "file")
	_ = os.WriteFile(file, nil, 0o600)
	redisURL := "redis://" + mini.Addr()
	cases := map[string]map[string]string{
		"PIXEL_BURST":           {"PIXEL_BURST": "beaucoup"},
		"PIXEL_REFILL_MS":       {"PIXEL_REFILL_MS": "vite"},
		"REDIS_URL":             {"REDIS_URL": "not-a-url"},
		"redis:":                {"REDIS_URL": "redis://" + closedAddr(t)},
		"listen":                {"REDIS_URL": redisURL, "ADDR": "127.0.0.1:-1", "DB_PATH": ":memory:"},
		"migration":             {"REDIS_URL": redisURL, "JOURNAL_DIR": file},
		"sqlite":                {"REDIS_URL": redisURL, "DB_PATH": filepath.Join(file, "x.db")},
		"GOOGLE_CLIENT_SECRET":  {"REDIS_URL": "redis://" + mini.Addr(), "GOOGLE_CLIENT_ID": "cid"},
		"DISCORD_CLIENT_SECRET": {"REDIS_URL": "redis://" + mini.Addr(), "DISCORD_CLIENT_ID": "cid"},
	}
	for want, env := range cases {
		ctx, cancel := context.WithCancel(context.Background())
		err := Run(ctx, envOf(env))
		cancel()
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%v: error %v; want %q", env, err, want)
		}
	}
}

func TestRunServesUntilCancelled(t *testing.T) {
	mr := miniredis.RunT(t)
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	if err := Run(ctx, envOf(map[string]string{
		"REDIS_URL": "redis://" + mr.Addr(), "ADDR": "127.0.0.1:0", "DISCORD_CLIENT_ID": "cid", "DISCORD_CLIENT_SECRET": "secret",
		"ADMIN_IDS": "a1, a2", "DB_PATH": ":memory:", "JOURNAL_DIR": t.TempDir(),
	})); err != nil {
		t.Errorf("expected a clean shutdown, got %v", err)
	}
}

// closedAddr returns an address nothing listens on.
func closedAddr(t *testing.T) string {
	t.Helper()
	l, err := (&net.ListenConfig{}).Listen(context.Background(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := l.Addr().String()
	_ = l.Close()
	return addr
}
