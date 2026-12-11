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

// fill paints a rectangle, corners included: {"x0","y0","x1","y1","c"}, in any corner order.
func (s *Server) fill(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	var body struct{ X0, Y0, X1, Y1, C int }
	if !readJSON(w, r, 1024, &body) {
		return
	}
	x0, x1, y0, y1 := min(body.X0, body.X1), max(body.X0, body.X1), min(body.Y0, body.Y1), max(body.Y0, body.Y1)
	size := visit.live.store.Size()
	if !size.Valid(board.Pixel{X: x0, Y: y0, C: body.C}) || !size.Contains(x1, y1) {
		http.Error(w, "outside the board or not a colour", http.StatusBadRequest)
		return
	}
	if (x1-x0+1)*(y1-y0+1) > maxFill {
		http.Error(w, "too big", http.StatusRequestEntityTooLarge)
		return
	}
	visit.live.paintMu.Lock()
	defer visit.live.paintMu.Unlock()
	if err := visit.live.store.Fill(r.Context(), x0, y0, x1, y1, body.C); err != nil {
		storeError(w)
		return
	}
	pixels := make([]board.Pixel, 0, (x1-x0+1)*(y1-y0+1))
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; x++ {
			pixels = append(pixels, board.Pixel{X: x, Y: y, C: body.C})
		}
	}
	visit.live.hub.queue(pixels...) // one batch: everyone sees the rectangle appear at once
	w.WriteHeader(http.StatusNoContent)
}

// ban bans the account with a pseudo from the site, or lifts the ban: {"pseudo", "banned"}.
func (s *Server) ban(w http.ResponseWriter, r *http.Request, _ *boardVisit) {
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

// report stores a report from anyone who sees the board: {"x", "y", "reason", "comment"}. "other"
// and "bug" need a comment: the reason alone says nothing.
func (s *Server) report(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	if _, ok := s.reportQuotas.take(clientIP(r)); !ok {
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
	if !visit.live.store.Size().Contains(body.X, body.Y) || !slices.Contains(board.Reasons, body.Reason) ||
		utf8.RuneCountInString(body.Comment) > maxComment || (body.Comment == "" && (body.Reason == "other" || body.Reason == "bug")) {
		http.Error(w, "bad report", http.StatusBadRequest)
		return
	}
	rep := board.Report{
		ID: rand.Text(), X: body.X, Y: body.Y, Reason: body.Reason, Comment: body.Comment,
		By: visit.user.Pseudo, At: s.now().UnixMilli(),
	}
	switch err := visit.live.store.AddReport(r.Context(), &rep); {
	case errors.Is(err, board.ErrTooManyReports):
		http.Error(w, "too many pending reports", http.StatusServiceUnavailable)
	case err != nil:
		storeError(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// reports lists the board's pending reports, newest first.
func (s *Server) reports(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	list, err := visit.live.store.Reports(r.Context())
	if err != nil {
		storeError(w)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, list)
}

// dismissReport removes a report once handled.
func (s *Server) dismissReport(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	if err := visit.live.store.DeleteReport(r.Context(), r.PathValue("report")); err != nil {
		storeError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
