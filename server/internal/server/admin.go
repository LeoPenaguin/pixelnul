package server

import (
	"crypto/rand"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
)

// ponytail: one fill is broadcast as one batch (~12 bytes a pixel per client): capped at a chunk's
// area. Bigger fills → tell the clients to reload the chunks instead.
const maxFill = board.ChunkSize * board.ChunkSize

// adminOnly lets only a signed-in admin through; anyone else gets a 403.
func (s *Server) adminOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if u, ok := s.user(r); !ok || !s.opts.Admins[u.ID] {
			http.Error(w, "admins only", http.StatusForbidden)
			return
		}
		next(w, r)
	}
}

// fill paints a rectangle, corners included: {"x0","y0","x1","y1","c"}, in any corner order.
func (s *Server) fill(w http.ResponseWriter, r *http.Request) {
	var body struct{ X0, Y0, X1, Y1, C int }
	if !readJSON(w, r, 1024, &body) {
		return
	}
	x0, x1, y0, y1 := min(body.X0, body.X1), max(body.X0, body.X1), min(body.Y0, body.Y1), max(body.Y0, body.Y1)
	if !(board.Pixel{X: x0, Y: y0, C: body.C}).Valid() || !board.InWorld(x1, y1) {
		http.Error(w, "outside the world or not a colour", http.StatusBadRequest)
		return
	}
	if (x1-x0+1)*(y1-y0+1) > maxFill {
		http.Error(w, "too big", http.StatusRequestEntityTooLarge)
		return
	}
	s.paintMu.Lock()
	defer s.paintMu.Unlock()
	if err := s.store.Fill(r.Context(), x0, y0, x1, y1, body.C); err != nil {
		redisError(w)
		return
	}
	pixels := make([]board.Pixel, 0, (x1-x0+1)*(y1-y0+1))
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; x++ {
			pixels = append(pixels, board.Pixel{X: x, Y: y, C: body.C})
		}
	}
	s.hub.queue(pixels...) // one batch: everyone sees the rectangle appear at once
	w.WriteHeader(http.StatusNoContent)
}

// ban bans the account owning a pseudo, or lifts the ban: {"pseudo", "banned"}.
func (s *Server) ban(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Pseudo string
		Banned bool
	}
	if !readJSON(w, r, 1024, &body) {
		return
	}
	if !accountError(w, s.accounts.SetBanned(r.Context(), strings.TrimSpace(body.Pseudo), body.Banned)) {
		w.WriteHeader(http.StatusNoContent)
	}
}

// maxComment is the longest report description, in characters.
const maxComment = 500

// report stores a report from anyone, signed in or not: {"x", "y", "reason", "comment"}. "other"
// and "bug" need a comment: the reason alone says nothing.
func (s *Server) report(w http.ResponseWriter, r *http.Request) {
	if !s.reportQuotas.get(clientIP(r)).Allow() {
		http.Error(w, "too many reports", http.StatusTooManyRequests)
		return
	}
	var body struct {
		X, Y            int
		Reason, Comment string
	}
	if !readJSON(w, r, 4096, &body) {
		return
	}
	body.Comment = strings.TrimSpace(body.Comment)
	if !board.InWorld(body.X, body.Y) || !slices.Contains(board.Reasons, body.Reason) ||
		utf8.RuneCountInString(body.Comment) > maxComment || (body.Comment == "" && (body.Reason == "other" || body.Reason == "bug")) {
		http.Error(w, "bad report", http.StatusBadRequest)
		return
	}
	var by string
	if u, ok := s.user(r); ok {
		by = u.Pseudo
	}
	rep := board.Report{ID: rand.Text(), X: body.X, Y: body.Y, Reason: body.Reason, Comment: body.Comment, By: by, At: s.now().UnixMilli()}
	switch err := s.store.AddReport(r.Context(), &rep); {
	case errors.Is(err, board.ErrTooManyReports):
		http.Error(w, "too many pending reports", http.StatusServiceUnavailable)
	case err != nil:
		redisError(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// reports lists the pending reports, newest first.
func (s *Server) reports(w http.ResponseWriter, r *http.Request) {
	list, err := s.store.Reports(r.Context())
	if err != nil {
		redisError(w)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, list)
}

// dismissReport removes a report once handled.
func (s *Server) dismissReport(w http.ResponseWriter, r *http.Request) {
	if err := s.store.DeleteReport(r.Context(), r.PathValue("id")); err != nil {
		redisError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
