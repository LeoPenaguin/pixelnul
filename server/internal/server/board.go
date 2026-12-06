package server

import (
	"context"
	"net/http"
	"strconv"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
)

// Read-only routes: the world, its pixels and its statistics, open to anyone.

func (s *Server) config(w http.ResponseWriter, _ *http.Request) {
	names := make([]string, len(s.opts.Providers)) // in the configured order: the front shows them so
	for i, p := range s.opts.Providers {
		names[i] = p.Name
	}
	writeJSON(w, map[string]any{
		"chunkSize":   board.ChunkSize,
		"worldWidth":  board.WorldWidth,
		"worldHeight": board.WorldHeight,
		"palette":     board.PaletteRows,
		"quota":       map[string]any{"burst": s.opts.Burst, "refillMs": s.opts.Refill.Milliseconds()},
		"auth":        names,
	})
}

// chunkRoute serves one byte per pixel of a chunk: its colours (Chunk) or its change counts
// (Heat). It may be shorter than 65,536 bytes (or empty): the rest is 0.
func (s *Server) chunkRoute(get func(ctx context.Context, cx, cy int) ([]byte, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cx, cy, ok := pathInts(r, "cx", "cy")
		if !ok || !board.ChunkInWorld(cx, cy) {
			http.Error(w, "bad chunk", http.StatusBadRequest)
			return
		}
		data, err := get(r.Context(), cx, cy)
		if err != nil {
			redisError(w)
			return
		}
		writeBytes(w, r, data)
	}
}

// boardImage returns the whole board as a PNG (link previews, posts), redrawn at most every imageMaxAge.
func (s *Server) boardImage(w http.ResponseWriter, r *http.Request) {
	img, err := s.image.get(r.Context(), s.now(), s.store.PNG)
	if err != nil {
		redisError(w)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(int(imageMaxAge.Seconds())))
	_, _ = w.Write(img)
}

// statsRoute returns the world statistics and the number of connected clients, recomputed at
// most every statsMaxAge.
func (s *Server) statsRoute(w http.ResponseWriter, r *http.Request) {
	now := s.now()
	stats, err := s.stats.get(r.Context(), now, func(ctx context.Context) ([]byte, error) {
		stats, err := s.store.Stats(ctx, now.UnixMilli())
		if err != nil {
			return nil, err
		}
		top, err := s.topPlayers(ctx, stats.Top)
		if err != nil {
			return nil, err
		}
		return mustJSON(struct {
			board.Stats
			Online int      `json:"online"`
			Top    []player `json:"top"`
		}{stats, s.hub.online(), top}), nil
	})
	if err != nil {
		redisError(w)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(stats)
}

type player struct {
	Pseudo string `json:"pseudo"`
	N      int64  `json:"n"`
}

// topLen is how many of the day's best painters the stats show.
const topLen = 10

// topPlayers names the day's best painters, skipping deleted accounts.
func (s *Server) topPlayers(ctx context.Context, scores []board.Score) ([]player, error) {
	ids := make([]string, len(scores))
	for i, sc := range scores {
		ids[i] = sc.User
	}
	pseudos, err := s.accounts.Pseudos(ctx, ids)
	if err != nil {
		return nil, err
	}
	top := []player{}
	for i, p := range pseudos {
		if p != "" && len(top) < topLen {
			top = append(top, player{p, scores[i].N})
		}
	}
	return top, nil
}

// pixelInfo returns the colour, change count, time of the last change (null if never changed) and
// pseudo of the last painter.
func (s *Server) pixelInfo(w http.ResponseWriter, r *http.Request) {
	if !s.lookups.get(clientIP(r)).Allow() {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	x, y, ok := pathInts(r, "x", "y")
	if !ok || !board.InWorld(x, y) {
		http.Error(w, "bad pixel", http.StatusBadRequest)
		return
	}
	info, err := s.store.Info(r.Context(), x, y)
	if err != nil {
		redisError(w)
		return
	}
	// The last painter's pseudo; null if anonymous or deleted.
	var painter *string
	if info.User != "" {
		pseudos, err := s.accounts.Pseudos(r.Context(), []string{info.User})
		if err != nil {
			redisError(w)
			return
		}
		if pseudos[0] != "" {
			painter = &pseudos[0]
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, struct {
		board.Info
		By *string `json:"by"`
	}{info, painter})
}
