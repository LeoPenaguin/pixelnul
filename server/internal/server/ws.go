package server

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"

	"github.com/coder/websocket"
	"golang.org/x/time/rate"
)

// Protocol, on /ws/{id} (/ws: the public board): the client sends {"x","y","c"}; the server answers
// {"t":"q","n"} (remaining quota) and broadcasts the board's {"t":"b","p":[…]} batches. With sign-in on,
// only a signed-in user with a pseudo, allowed to place pixels on the board, can paint, and its quota
// (sent on connection) follows the account across tabs and devices; the user is read at connection (the
// front reconnects after signing in or out), their rights on every paint.
func (s *Server) ws(w http.ResponseWriter, r *http.Request) {
	live, ok := s.wsBoard(w, r)
	if !ok {
		return
	}
	ip := clientIP(r)
	visitor, user := s.visitor(r, ip)
	if !s.conns.acquire(ip) {
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	defer s.conns.release(ip)

	// Accept checks the Origin (same origin only): in dev, Vite proxies /ws.
	// Batches of digits compress well. No context takeover: no 1.2 MB writer kept per connection;
	// messages under 512 bytes go uncompressed, and Safari does not negotiate it at all.
	// ponytail: each batch is compressed once per client; compress once for all if CPU becomes the limit.
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover})
	if err != nil {
		return
	}
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(256)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	_ = live.store.Visit(ctx, visitor, s.now().UnixMilli()) // best effort: a lost count is not worth a lost connection
	send := live.hub.subscribe(visitor, cancel)
	defer live.hub.unsubscribe(send)
	go s.writeLoop(ctx, conn, send)
	quota := live.store.ID() + "|" + visitor
	if s.mayPlace(ctx, live.store.ID(), user) {
		s.sendQuota(s.quotas.get(quota), send)
	}

	flood := rate.NewLimiter(10, 20) // messages per second: beyond that, the connection is closed
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		if !flood.Allow() {
			_ = conn.Close(websocket.StatusPolicyViolation, "rate limit")
			return
		}
		if p, ok := live.store.Size().ParsePixel(data); ok {
			s.place(ctx, live, quota, user, p, send)
		}
	}
}

// wsBoard is the board a connection is for, if the user may see it; false (and an answer) otherwise.
func (s *Server) wsBoard(w http.ResponseWriter, r *http.Request) (*liveBoard, bool) {
	id := r.PathValue("id")
	if id == "" {
		id = board.Main
	}
	target, err := s.spaces.Board(r.Context(), id)
	if errors.Is(err, space.ErrNotFound) {
		http.Error(w, "no such board", http.StatusNotFound)
		return nil, false
	}
	if err != nil {
		storeError(w)
		return nil, false
	}
	user, signedIn := s.user(r)
	access, err := s.access(r.Context(), &target, user, signedIn)
	if err != nil {
		storeError(w)
		return nil, false
	}
	if !access.See {
		refuse(w, signedIn)
		return nil, false
	}
	return s.liveBoard(&target), true
}

// visitor is who a connection counts as (quota, online, daily visitors): the account if signed in, the IP
// otherwise; user is the account id ("" if anonymous).
func (s *Server) visitor(r *http.Request, ip string) (visitor, user string) {
	u, ok := s.user(r)
	if !ok {
		return ip, ""
	}
	return "u:" + u.ID, u.ID
}

// place paints a pixel for a user ("" if anonymous) if they may place pixels on the board and their quota
// (counted under `key`) allows it, and returns the remaining quota, also when refused: the front counted the pixel.
func (s *Server) place(ctx context.Context, live *liveBoard, key, user string, pixel board.Pixel, reply chan []byte) {
	if !s.mayPlace(ctx, live.store.ID(), user) {
		s.sendQuota(s.quotas.get(key), reply)
		return
	}
	q, ok := s.quotas.take(key)
	s.sendQuota(q, reply)
	if !ok {
		return
	}
	live.paintMu.Lock()
	defer live.paintMu.Unlock()
	if err := live.store.Paint(ctx, pixel, s.now().UnixMilli(), user); err == nil {
		live.hub.queue(pixel)
	}
}

// writeLoop sends messages to the client and pings it. A write or ping slower than writeTimeout
// (client gone without a word, or no longer reading) closes the connection, which also fails the
// read and frees its slot.
func (s *Server) writeLoop(ctx context.Context, conn *websocket.Conn, send chan []byte) {
	ping := time.NewTicker(s.pingEvery)
	defer ping.Stop()
	for {
		var write func(context.Context) error
		select {
		case msg := <-send:
			write = func(ctx context.Context) error { return conn.Write(ctx, websocket.MessageText, msg) }
		case <-ping.C:
			write = conn.Ping // answered by the browser while the connection reads
		case <-ctx.Done():
			return
		}
		wctx, cancel := context.WithTimeout(ctx, s.writeTimeout)
		err := write(wctx)
		cancel()
		if err != nil {
			_ = conn.CloseNow()
			return
		}
	}
}
