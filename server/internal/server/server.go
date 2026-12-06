// Package server serves the board over HTTP and WebSocket: routes, quotas, pixel broadcast.
package server

import (
	"context"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/account"
	"github.com/LeoPenaguin/pixelnul/server/internal/board"

	"golang.org/x/time/rate"
)

const (
	maxConnsIP   = 10
	lookupsBurst = 20               // pixel history lookups in a row per IP
	lookupsRate  = 10               // per second after that: the front asks at most ~5/s (after a 200 ms pause)
	statsMaxAge  = 10 * time.Second // the stats scan the whole world: computed at most this often
	imageMaxAge  = 10 * time.Second // same for the board image
	reportsBurst = 3                // reports in a row per IP, then one more per reportEvery
	reportEvery  = time.Minute
)

// Options tunes the pixel quota and the sign-in.
type Options struct {
	Burst  int           // pixels that can be painted in a row
	Refill time.Duration // time to regain one pixel; 0 = unlimited
	// Sign-in providers; none = sign-in off. PublicURL is where the site is served (e.g.
	// https://pixels.example): the providers call back under it, and https makes cookies Secure.
	Providers  []*Provider
	PublicURL  string
	Admins     map[string]bool // user ids allowed to moderate (fill a rectangle, ban); needs sign-in
	JournalDir string          // where the paint journal's finished days are archived
}

// Server is the state shared by the routes (storage, quotas, connections, broadcast).
type Server struct {
	store     *board.Store
	accounts  *account.Store
	providers map[string]*Provider // by name
	opts      Options
	quotas    *quotas // per account when sign-in is on, per IP otherwise
	lookups   *quotas // pixel history requests, per IP
	// Reports, per IP.
	reportQuotas *quotas
	conns        *connLimit
	hub          *hub

	// ponytail: global lock around painting so Redis order = broadcast order. One Redis round trip
	// per paint under it: ~20k pixels/s with a local Redis, ~1/RTT with a remote one (1 ms → 1k/s);
	// beyond that, lock per chunk.
	paintMu sync.Mutex

	stats *cached // /api/stats
	image *cached // /api/board.png

	flushEvery   time.Duration // batch broadcast interval
	forgetEvery  time.Duration // quota cleanup interval
	archiveEvery time.Duration // paint journal archive interval
	pingEvery    time.Duration // WebSocket liveness check interval
	writeTimeout time.Duration // a WebSocket write or ping slower than this closes the connection
	now          func() time.Time
}

// New creates a server; Loop must run for pixels to be broadcast.
func New(store *board.Store, accounts *account.Store, opts *Options) *Server {
	settings := *opts
	settings.Burst = max(settings.Burst, 1)
	every := rate.Inf
	if settings.Refill > 0 {
		every = rate.Every(settings.Refill)
	}
	providers := make(map[string]*Provider, len(settings.Providers))
	for _, p := range settings.Providers {
		providers[p.Name] = p
	}
	return &Server{
		store:        store,
		accounts:     accounts,
		providers:    providers,
		opts:         settings,
		quotas:       newQuotas(settings.Burst, every),
		lookups:      newQuotas(lookupsBurst, lookupsRate),
		reportQuotas: newQuotas(reportsBurst, rate.Every(reportEvery)),
		conns:        newConnLimit(maxConnsIP),
		hub:          newHub(),
		stats:        &cached{maxAge: statsMaxAge},
		image:        &cached{maxAge: imageMaxAge},
		flushEvery:   100 * time.Millisecond,
		forgetEvery:  time.Minute,
		archiveEvery: time.Hour,
		pingEvery:    30 * time.Second,
		writeTimeout: 10 * time.Second,
		now:          time.Now,
	}
}

// Handler returns the HTTP and WebSocket routes.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/config", s.config)
	mux.HandleFunc("GET /api/chunks/{cx}/{cy}", s.chunkRoute(s.store.Chunk))
	mux.HandleFunc("GET /api/heat/{cx}/{cy}", s.chunkRoute(s.store.Heat))
	mux.HandleFunc("GET /api/stats", s.statsRoute)
	mux.HandleFunc("GET /api/board.png", s.boardImage)
	mux.HandleFunc("GET /api/pixels/{x}/{y}", s.pixelInfo)
	mux.HandleFunc("GET /ws", s.ws)
	mux.HandleFunc("GET /api/me", s.me)
	if s.auth() {
		mux.HandleFunc("GET /api/auth/{provider}/login", s.login)
		mux.HandleFunc("GET /api/auth/{provider}/callback", s.callback)
		mux.HandleFunc("POST /api/auth/logout", jsonOnly(s.logout))
		mux.HandleFunc("POST /api/me/pseudo", jsonOnly(s.setPseudo))
		mux.HandleFunc("DELETE /api/me", jsonOnly(s.deleteMe))
		mux.HandleFunc("POST /api/reports", jsonOnly(s.report)) // read by admins only: needs sign-in
		mux.HandleFunc("POST /api/admin/fill", jsonOnly(s.adminOnly(s.fill)))
		mux.HandleFunc("POST /api/admin/ban", jsonOnly(s.adminOnly(s.ban)))
		mux.HandleFunc("GET /api/admin/reports", s.adminOnly(s.reports))
		mux.HandleFunc("DELETE /api/admin/reports/{id}", jsonOnly(s.adminOnly(s.dismissReport)))
	}
	return mux
}

// Loop broadcasts batches and cleans up quotas until ctx is cancelled.
func (s *Server) Loop(ctx context.Context) {
	go s.archiveLoop(ctx) // writing a day's archive can take a while: not in the way of the broadcast
	flush := time.NewTicker(s.flushEvery)
	forget := time.NewTicker(s.forgetEvery)
	defer flush.Stop()
	defer forget.Stop()
	for {
		select {
		case <-flush.C:
			s.hub.flush()
		case <-forget.C:
			s.quotas.forgetFull()
			s.lookups.forgetFull()
			s.reportQuotas.forgetFull()
		case <-ctx.Done():
			return
		}
	}
}

// archiveLoop moves the paint journal's finished days from Redis to files, every archiveEvery.
func (s *Server) archiveLoop(ctx context.Context) {
	t := time.NewTicker(s.archiveEvery)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			if err := s.store.ArchiveJournal(ctx, s.opts.JournalDir, s.now().UnixMilli()); err != nil {
				log.Println("journal archive:", err)
			}
		case <-ctx.Done():
			return
		}
	}
}

// sendQuota tells a client how many pixels its quota holds.
func (s *Server) sendQuota(q *rate.Limiter, reply chan []byte) {
	if s.opts.Refill > 0 {
		trySend(reply, mustJSON(map[string]any{"t": "q", "n": q.Tokens()}))
	}
}

// place paints a pixel for a user ("" if anonymous) if its quota (counted under `key`) allows
// it, and returns the remaining quota.
func (s *Server) place(ctx context.Context, key, user string, pixel board.Pixel, reply chan []byte) {
	if user != "" && !s.accounts.CanPaint(ctx, user) { // banned or deleted since the connection opened
		return
	}
	q := s.quotas.get(key)
	ok := q.Allow()
	s.sendQuota(q, reply)
	if !ok {
		return
	}
	s.paintMu.Lock()
	defer s.paintMu.Unlock()
	if err := s.store.Paint(ctx, pixel, s.now().UnixMilli(), user); err == nil {
		s.hub.queue(pixel)
	}
}

// auth tells if sign-in is on (painting then needs an account with a pseudo).
func (s *Server) auth() bool { return len(s.providers) > 0 }
