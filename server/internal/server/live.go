package server

import (
	"context"
	"errors"
	"net/http"
	"sync"

	"github.com/LeoPenaguin/pixelnul/server/internal/account"
	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"
)

// liveBoard is what the server keeps for a board it has served: its pixels' store, its broadcast and its
// cached answers.
// ponytail: kept for the server's life (a hub and two caches, a few KB each); drop idle ones when there are
// tens of thousands.
type liveBoard struct {
	store *board.Store
	hub   *hub
	stats *cached
	image *cached

	// ponytail: a lock per board around painting so Redis order = broadcast order. One Redis round trip
	// per paint under it: ~20k pixels/s with a local Redis; beyond that, lock per chunk.
	paintMu sync.Mutex
}

// liveBoard returns the live state of a board, made on first use.
func (s *Server) liveBoard(target *space.Board) *liveBoard {
	s.liveMu.Lock()
	defer s.liveMu.Unlock()
	live := s.live[target.ID]
	if live == nil {
		live = &liveBoard{
			store: board.NewStore(s.rdb, target.ID, board.Sizes[target.Size]),
			hub:   newHub(),
			stats: &cached{maxAge: statsMaxAge},
			image: &cached{maxAge: imageMaxAge},
		}
		s.live[target.ID] = live
	}
	return live
}

// liveBoards lists the live boards.
func (s *Server) liveBoards() []*liveBoard {
	s.liveMu.Lock()
	defer s.liveMu.Unlock()
	boards := make([]*liveBoard, 0, len(s.live))
	for _, live := range s.live {
		boards = append(boards, live)
	}
	return boards
}

// boardVisit is a request on a board: the board, who asks, and what they may do there.
type boardVisit struct {
	board    space.Board
	live     *liveBoard
	user     account.User
	signedIn bool
	access   space.Access
}

type boardHandler func(w http.ResponseWriter, r *http.Request, visit *boardVisit)

// onBoard loads the board of the route and what the request's user may do on it, then calls h; a board that
// does not exist is a 404, one they may not see a 401 (signed out) or a 403.
func (s *Server) onBoard(handler boardHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		target, err := s.spaces.Board(r.Context(), r.PathValue("id"))
		if errors.Is(err, space.ErrNotFound) {
			http.Error(w, "no such board", http.StatusNotFound)
			return
		}
		if err != nil {
			storeError(w)
			return
		}
		visit := &boardVisit{board: target}
		visit.user, visit.signedIn = s.user(r)
		if visit.access, err = s.access(r.Context(), &target, visit.user, visit.signedIn); err != nil {
			storeError(w)
			return
		}
		if !visit.access.See {
			refuse(w, visit.signedIn)
			return
		}
		visit.live = s.liveBoard(&target)
		handler(w, r, visit)
	}
}

// refuse answers a request its user may not make: 401 when signed out (signing in may help), 403 otherwise.
func refuse(w http.ResponseWriter, signedIn bool) {
	if signedIn {
		http.Error(w, "not allowed", http.StatusForbidden)
		return
	}
	http.Error(w, "sign in", http.StatusUnauthorized)
}

// teamOnly lets through the board's team (owners only if own); anyone else gets a 403.
func teamOnly(handler boardHandler, own bool) boardHandler {
	return func(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
		if !visit.access.Admin || own && !visit.access.Own {
			http.Error(w, "team only", http.StatusForbidden)
			return
		}
		handler(w, r, visit)
	}
}

// access computes what a user (zero if signed out) may do on a board. Without sign-in (development), everyone
// counts as signed in. A ban from the site takes every role away.
func (s *Server) access(ctx context.Context, target *space.Board, user account.User, signedIn bool) (space.Access, error) {
	who := space.Who{SignedIn: signedIn || !s.auth(), SiteAdmin: signedIn && s.opts.Admins[user.ID] && !user.Banned}
	if signedIn {
		spaceRole, role, err := s.spaces.Roles(ctx, target, user.ID)
		if err != nil {
			return space.Access{}, err
		}
		who.SpaceRole, who.Role = spaceRole, role
		if user.Banned {
			who.SpaceRole, who.Role = "", space.Banned
		}
	}
	return space.Rights(target, who), nil
}

// mayPlace tells if a user ("" if signed out) may place a pixel on a board now. Read again on every paint: a
// ban, a role or a setting changed since the connection opened applies at once. False on a storage error.
// ponytail: three reads (board, account, roles) per paint; cache them for a second if paints per second
// grow large.
func (s *Server) mayPlace(ctx context.Context, id, userID string) bool {
	target, err := s.spaces.Board(ctx, id)
	if err != nil {
		return false
	}
	if !s.auth() {
		return true
	}
	if userID == "" {
		return false
	}
	pseudo, ok := s.accounts.Allowed(ctx, userID)
	if !ok {
		return false
	}
	access, err := s.access(ctx, &target, account.User{ID: userID}, true)
	return err == nil && access.Place && pseudo != ""
}

// storeError answers a failure of Redis or SQLite.
func storeError(w http.ResponseWriter) {
	http.Error(w, "storage error", http.StatusInternalServerError)
}
