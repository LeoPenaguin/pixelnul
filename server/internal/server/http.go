package server

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// jsonOnly refuses a body that is not JSON (415). A page of another site can only send a form or
// text without a CORS preflight: on top of SameSite=Lax, this keeps every change out of its reach.
func jsonOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mt != "application/json" {
			http.Error(w, "JSON only", http.StatusUnsupportedMediaType)
			return
		}
		next(w, r)
	}
}

// readJSON decodes a body of at most limit bytes into v; false (and a 400) if it cannot.
func readJSON(w http.ResponseWriter, r *http.Request, limit int64, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit)).Decode(v); err != nil {
		http.Error(w, "bad body", http.StatusBadRequest)
		return false
	}
	return true
}

// pathInts reads two integer path segments; false if either is not one.
func pathInts(r *http.Request, a, b string) (x, y int, ok bool) {
	x, err1 := strconv.Atoi(r.PathValue(a))
	y, err2 := strconv.Atoi(r.PathValue(b))
	return x, y, err1 == nil && err2 == nil
}

func redisError(w http.ResponseWriter) {
	http.Error(w, "redis error", http.StatusInternalServerError)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// writeBytes sends raw bytes, gzipped when the client accepts it.
func writeBytes(w http.ResponseWriter, r *http.Request, data []byte) {
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Vary", "Accept-Encoding")
	// Mostly white (zeros): 64 KB shrinks to a few hundred bytes.
	if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		_, _ = w.Write(data)
		return
	}
	w.Header().Set("Content-Encoding", "gzip")
	gz := gzip.NewWriter(w)
	_, _ = gz.Write(data)
	_ = gz.Close()
}

// clientIP is the IP quotas and limits are counted against. A loopback peer is the local reverse proxy,
// which appends the real client as the last X-Forwarded-For entry; earlier entries are client-supplied.
func clientIP(r *http.Request) string {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	fwd := r.Header.Values("X-Forwarded-For")
	if len(fwd) == 0 || !net.ParseIP(ip).IsLoopback() {
		return ip
	}
	hops := strings.Split(fwd[len(fwd)-1], ",")
	return strings.TrimSpace(hops[len(hops)-1])
}

// cached keeps an answer that is costly to compute (it reads the whole world) for maxAge.
type cached struct {
	maxAge time.Duration

	mu   sync.Mutex
	data []byte
	at   time.Time
}

// get returns the kept answer, computed again once older than maxAge.
func (c *cached) get(ctx context.Context, now time.Time, compute func(context.Context) ([]byte, error)) ([]byte, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.data == nil || now.Sub(c.at) >= c.maxAge {
		data, err := compute(ctx)
		if err != nil {
			return nil, err
		}
		c.data, c.at = data, now
	}
	return c.data, nil
}
