package server

import (
	"context"
	"net/http"
	"strconv"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"
)

// Read-only routes: a board, its pixels and its statistics, for whoever may see it.

// config is what is the same on every board: chunks, palette, quota, sign-in.
func (s *Server) config(w http.ResponseWriter, _ *http.Request) {
	names := make([]string, len(s.opts.Providers)) // in the configured order: the front shows them so
	for i, p := range s.opts.Providers {
		names[i] = p.Name
	}
	writeJSON(w, map[string]any{
		"chunkSize": board.ChunkSize,
		"palette":   board.PaletteRows,
		"quota":     map[string]any{"burst": s.opts.Burst, "refillMs": s.opts.Refill.Milliseconds()},
		"auth":      names,
	})
}

// boardInfo describes a board, and what the asking user may do on it.
func (s *Server) boardInfo(w http.ResponseWriter, _ *http.Request, visit *boardVisit) {
	w.Header().Set("Cache-Control", "no-store")
	size := board.Sizes[visit.board.Size]
	writeJSON(w, struct {
		space.Board
		Width  int          `json:"width"`
		Height int          `json:"height"`
		Access space.Access `json:"access"`
	}{visit.board, size.Width, size.Height, visit.access})
}

// chunkCoords reads the chunk of the route; false (and a 400) if it is not one of the board's.
func chunkCoords(w http.ResponseWriter, r *http.Request, visit *boardVisit) (cx, cy int, ok bool) {
	cx, cy, ok = pathInts(r, "cx", "cy")
	if !ok || !visit.live.store.Size().HasChunk(cx, cy) {
		http.Error(w, "bad chunk", http.StatusBadRequest)
		return 0, 0, false
	}
	return cx, cy, true
}

// chunk serves one byte per pixel of a chunk, its colour. It may be shorter than 65,536 bytes (or empty):
// the rest is 0.
func (s *Server) chunk(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	cx, cy, ok := chunkCoords(w, r, visit)
	if !ok {
		return
	}
	data, err := visit.live.store.Chunk(r.Context(), cx, cy)
	if err != nil {
		storeError(w)
		return
	}
	writeBytes(w, r, data)
}

// heat serves one byte per pixel of a chunk, its change count (capped at 255).
func (s *Server) heat(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	cx, cy, ok := chunkCoords(w, r, visit)
	if !ok {
		return
	}
	data, err := visit.live.store.Heat(r.Context(), cx, cy)
	if err != nil {
		storeError(w)
		return
	}
	writeBytes(w, r, data)
}

// mainImage is the public board as a PNG: the link previews of the home page.
func (s *Server) mainImage(w http.ResponseWriter, r *http.Request) {
	r.SetPathValue("id", board.Main)
	s.onBoard(s.boardImage)(w, r)
}

// boardImage returns the whole board as a PNG (link previews, posts), redrawn at most every imageMaxAge.
// Cached publicly only for a board everyone sees.
func (s *Server) boardImage(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	img, err := visit.live.image.get(r.Context(), s.now(), visit.live.store.PNG)
	if err != nil {
		storeError(w)
		return
	}
	scope := "private"
	if visit.board.See == space.Everyone {
		scope = "public"
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", scope+", max-age="+strconv.Itoa(int(imageMaxAge.Seconds())))
	_, _ = w.Write(img)
}

// statsRoute returns the board's statistics and the number of connected clients, recomputed at most every
// statsMaxAge.
func (s *Server) statsRoute(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	now := s.now()
	stats, err := visit.live.stats.get(r.Context(), now, func(ctx context.Context) ([]byte, error) {
		stats, err := visit.live.store.Stats(ctx, now.UnixMilli())
		if err != nil {
			return nil, err
		}
		return mustJSON(struct {
			board.Stats
			Online int `json:"online"`
		}{stats, visit.live.hub.online()}), nil
	})
	if err != nil {
		storeError(w)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(stats)
}

// pixelInfo returns the colour, change count, time of the last change (null if never changed) and
// pseudo of the last painter on this board.
func (s *Server) pixelInfo(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	if _, ok := s.lookups.take(clientIP(r)); !ok {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	x, y, ok := pathInts(r, "x", "y")
	if !ok || !visit.live.store.Size().Contains(x, y) {
		http.Error(w, "bad pixel", http.StatusBadRequest)
		return
	}
	info, err := visit.live.store.Info(r.Context(), x, y)
	if err != nil {
		storeError(w)
		return
	}
	painter, err := s.pseudo(r.Context(), info.User)
	if err != nil {
		storeError(w)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, struct {
		board.Info
		By *string `json:"by"`
	}{info, painter})
}

// pseudo is a user's pseudo; nil if anonymous, deleted, or without a pseudo.
func (s *Server) pseudo(ctx context.Context, user string) (*string, error) {
	if user == "" {
		return nil, nil
	}
	pseudos, err := s.accounts.Pseudos(ctx, []string{user})
	if err != nil || pseudos[0] == "" {
		return nil, err
	}
	return &pseudos[0], nil
}
