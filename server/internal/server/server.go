// Package server serves the boards over HTTP and WebSocket: routes, rights, quotas, pixel broadcast.
package server

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/account"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"

	"github.com/redis/go-redis/v9"
	"golang.org/x/time/rate"
)

const (
	maxConnsIP   = 10
	lookupsBurst = 20               // pixel history lookups in a row per IP
	lookupsRate  = 10               // per second after that: the front asks at most ~5/s (after a 200 ms pause)
	statsMaxAge  = 10 * time.Second // the stats scan the whole board: computed at most this often
	imageMaxAge  = 10 * time.Second // same for the board's image
	reportsBurst = 3                // reports in a row per IP, then one more per reportEvery
	reportEvery  = time.Minute
)

// pixelCeilings are what no human reaches, per account (all its tabs, devices and boards), or per IP
// without sign-in: a short one against scripts, a long one against slow bots painting all day.
// ponytail: per IP without sign-in, a crowd behind one NAT could reach them; keep a sign-in provider on.
const (
	secondBurst  = 30   // pixels in a row
	secondRate   = 8    // pixels per second after that
	hourBurst    = 3000 // pixels in a row
	hourlyPixels = 3000 // pixels per hour after that
)

// Options tunes the sign-in and the journal.
type Options struct {
	// Sign-in providers; none = sign-in off. PublicURL is where the site is served (e.g.
	// https://pixels.example): the providers call back under it, and https makes cookies Secure.
	Providers  []*Provider
	PublicURL  string
	Admins     map[string]bool // user ids of the site admins: the public board's team
	JournalDir string          // where the paint journal's finished days are archived, one folder per board
}

// Server is the state shared by the routes (storage, quotas, connections, broadcast).
type Server struct {
	rdb       redis.UniversalClient
	accounts  *account.Store
	spaces    *space.Store
	providers map[string]*Provider // by name
	opts      Options
	// Pixels per account when sign-in is on, per IP otherwise (pixelCeilings).
	pixelsPerSecond, pixelsPerHour *quotas
	lookups                        *quotas // pixel history requests, per IP
	// Reports, per IP.
	reportQuotas *quotas
	conns        *connLimit

	liveMu sync.Mutex
	live   map[string]*liveBoard // the boards opened since the start, by id

	flushEvery   time.Duration // batch broadcast interval
	forgetEvery  time.Duration // quota cleanup interval
	archiveEvery time.Duration // paint journal archive interval
	pingEvery    time.Duration // WebSocket liveness check interval
	writeTimeout time.Duration // a WebSocket write or ping slower than this closes the connection
	now          func() time.Time
}

// New creates a server; Loop must run for pixels to be broadcast.
func New(rdb redis.UniversalClient, accounts *account.Store, spaces *space.Store, opts *Options) *Server {
	settings := *opts
	providers := make(map[string]*Provider, len(settings.Providers))
	for _, p := range settings.Providers {
		providers[p.Name] = p
	}
	return &Server{
		rdb:             rdb,
		accounts:        accounts,
		spaces:          spaces,
		providers:       providers,
		opts:            settings,
		pixelsPerSecond: newQuotas(secondBurst, secondRate),
		pixelsPerHour:   newQuotas(hourBurst, rate.Every(time.Hour/hourlyPixels)),
		lookups:         newQuotas(lookupsBurst, lookupsRate),
		reportQuotas:    newQuotas(reportsBurst, rate.Every(reportEvery)),
		conns:           newConnLimit(maxConnsIP),
		live:            map[string]*liveBoard{},
		flushEvery:      100 * time.Millisecond,
		forgetEvery:     time.Minute,
		archiveEvery:    time.Hour,
		pingEvery:       30 * time.Second,
		writeTimeout:    10 * time.Second,
		now:             time.Now,
	}
}

// Handler returns the HTTP and WebSocket routes.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/config", s.config)
	mux.HandleFunc("GET /api/me", s.me)
	mux.HandleFunc("GET /api/board.png", s.mainImage) // the link previews of the home page point here
	mux.HandleFunc("GET /ws", s.ws)                   // the public board
	mux.HandleFunc("GET /ws/{id}", s.ws)
	s.boardRoutes(mux)
	if s.auth() {
		s.accountRoutes(mux)
		s.adminRoutes(mux)
	}
	return mux
}

// boardRoutes are a board's routes for whoever may see it.
func (s *Server) boardRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/boards/{id}", s.onBoard(s.boardInfo))
	mux.HandleFunc("GET /api/boards/{id}/chunks/{cx}/{cy}", s.onBoard(s.chunk))
	mux.HandleFunc("GET /api/boards/{id}/heat/{cx}/{cy}", s.onBoard(s.heat))
	mux.HandleFunc("GET /api/boards/{id}/stats", s.onBoard(s.statsRoute))
	mux.HandleFunc("GET /api/boards/{id}/image.png", s.onBoard(s.boardImage))
	mux.HandleFunc("GET /api/boards/{id}/pixels/{x}/{y}", s.onBoard(s.pixelInfo))
}

// accountRoutes are the sign-in and the account's own routes.
func (s *Server) accountRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/{provider}/login", s.login)
	mux.HandleFunc("GET /api/auth/{provider}/callback", s.callback)
	mux.HandleFunc("POST /api/auth/logout", jsonOnly(s.logout))
	mux.HandleFunc("DELETE /api/me", jsonOnly(s.deleteMe))
	mux.HandleFunc("POST /api/me/pseudo", jsonOnly(s.setPseudo))
	mux.HandleFunc("POST /api/boards/{id}/reports", jsonOnly(s.onBoard(s.report))) // read by the team only: needs sign-in
}

// adminRoutes are the board's team's routes: moderation, and for its owners its people and settings.
func (s *Server) adminRoutes(mux *http.ServeMux) {
	admin := func(h boardHandler) http.HandlerFunc { return s.onBoard(teamOnly(h, false)) }
	own := func(h boardHandler) http.HandlerFunc { return s.onBoard(teamOnly(h, true)) }
	mux.HandleFunc("POST /api/boards/{id}/fill", jsonOnly(admin(s.fill)))
	mux.HandleFunc("POST /api/boards/{id}/ban", jsonOnly(admin(s.ban)))
	mux.HandleFunc("GET /api/boards/{id}/reports", admin(s.reports))
	mux.HandleFunc("DELETE /api/boards/{id}/reports/{report}", jsonOnly(admin(s.dismissReport)))
	mux.HandleFunc("GET /api/boards/{id}/people", own(s.people))
	mux.HandleFunc("POST /api/boards/{id}/people", jsonOnly(own(s.setRole)))
	mux.HandleFunc("PATCH /api/boards/{id}", jsonOnly(own(s.setAccess)))
}

// Loop broadcasts batches and cleans up quotas until ctx is cancelled.
func (s *Server) Loop(ctx context.Context) {
	go s.archiveLoop(ctx) // writing archives can take a while: not in the way of the broadcast
	flush := time.NewTicker(s.flushEvery)
	forget := time.NewTicker(s.forgetEvery)
	defer flush.Stop()
	defer forget.Stop()
	for {
		select {
		case <-flush.C:
			for _, live := range s.liveBoards() {
				live.hub.flush()
			}
		case <-forget.C:
			s.pixelsPerSecond.forgetFull()
			s.pixelsPerHour.forgetFull()
			s.lookups.forgetFull()
			s.reportQuotas.forgetFull()
		case <-ctx.Done():
			return
		}
	}
}

// auth tells if sign-in is on (painting then needs an account with a pseudo).
func (s *Server) auth() bool { return len(s.providers) > 0 }
