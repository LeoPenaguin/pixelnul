package server

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/account"
	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"

	"github.com/redis/go-redis/v9"
)

// Run reads its configuration from the environment, connects to Redis, opens the SQLite database, gives the
// public board's old keys their prefix (once) and serves until ctx is cancelled.
func Run(ctx context.Context, getenv func(string) string) error {
	env := withDefaults(getenv)
	settings, err := options(getenv)
	if err != nil {
		return err
	}
	opt, err := redis.ParseURL(env("REDIS_URL", "redis://localhost:6379"))
	if err != nil {
		return fmt.Errorf("REDIS_URL: %w", err)
	}
	rdb := redis.NewClient(opt)
	defer func() { _ = rdb.Close() }()
	if err = rdb.Ping(ctx).Err(); err != nil {
		return fmt.Errorf("redis: %w", err)
	}

	if err = board.MigrateMain(ctx, rdb, settings.JournalDir); err != nil {
		return fmt.Errorf("migration: %w", err)
	}
	spaces, err := space.Open(ctx, env("DB_PATH", "pixelnul.db"))
	if err != nil {
		return err
	}
	defer func() { _ = spaces.Close() }()

	s := New(rdb, account.NewStore(rdb), spaces, settings)
	srv := &http.Server{Addr: env("ADDR", ":3007"), Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go s.Loop(ctx)
	go func() {
		<-ctx.Done()
		stop, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(stop)
	}()
	log.Println("listening on", srv.Addr)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// withDefaults reads a variable, or def when it is unset or empty.
func withDefaults(getenv func(string) string) func(k, def string) string {
	return func(k, def string) string {
		if v := getenv(k); v != "" {
			return v
		}
		return def
	}
}

// options reads the quota, sign-in and moderation settings from the environment.
func options(getenv func(string) string) (*Options, error) {
	env := withDefaults(getenv)
	burst, err := strconv.Atoi(env("PIXEL_BURST", "10"))
	if err != nil {
		return nil, fmt.Errorf("PIXEL_BURST: %w", err)
	}
	refillMs, err := strconv.Atoi(env("PIXEL_REFILL_MS", "1000"))
	if err != nil {
		return nil, fmt.Errorf("PIXEL_REFILL_MS: %w", err)
	}
	settings := &Options{
		Burst: burst, Refill: time.Duration(refillMs) * time.Millisecond,
		PublicURL:  env("PUBLIC_URL", "http://localhost:5173"),
		Admins:     map[string]bool{},
		JournalDir: env("JOURNAL_DIR", "journal"),
	}
	for _, id := range strings.FieldsFunc(getenv("ADMIN_IDS"), func(r rune) bool { return r == ',' || r == ' ' }) {
		settings.Admins[id] = true
	}
	settings.Providers, err = providers(getenv)
	return settings, err
}

// providers are the sign-in services turned on: a provider is on when its {NAME}_CLIENT_ID is set. The sign-in
// buttons follow this order.
func providers(getenv func(string) string) ([]*Provider, error) {
	var enabled []*Provider
	for _, provider := range []*Provider{
		{ //nolint:gosec // G101: public endpoints; the secrets come from the environment
			Name: "google", Scope: "openid", Prompt: "select_account",
			AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token",
		},
		{ //nolint:gosec // G101: public endpoints; the secrets come from the environment
			Name: "discord", Scope: "identify", Prompt: "none", // none: no consent page once authorised
			AuthURL: "https://discord.com/oauth2/authorize", TokenURL: "https://discord.com/api/oauth2/token",
			UserURL: "https://discord.com/api/users/@me",
		},
		{ //nolint:gosec // G101: public endpoints; the secrets come from the environment
			Name:    "github", // no scope (the public profile, of which only id is kept), no prompt
			AuthURL: "https://github.com/login/oauth/authorize", TokenURL: "https://github.com/login/oauth/access_token",
			UserURL: "https://api.github.com/user",
		},
	} {
		name := strings.ToUpper(provider.Name)
		if provider.ClientID = getenv(name + "_CLIENT_ID"); provider.ClientID == "" {
			continue
		}
		if provider.Secret = getenv(name + "_CLIENT_SECRET"); provider.Secret == "" {
			return nil, fmt.Errorf("%s_CLIENT_SECRET is required with %s_CLIENT_ID", name, name)
		}
		enabled = append(enabled, provider)
	}
	return enabled, nil
}
