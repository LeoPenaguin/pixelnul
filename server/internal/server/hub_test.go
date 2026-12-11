package server

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
)

func TestHubFlush(t *testing.T) {
	broadcast := newHub()
	byIP, byUser := broadcast.subscribe("1.2.3.4", func() {}), broadcast.subscribe("u:1", func() {})

	broadcast.flush()
	if len(byIP) != 0 {
		t.Fatal("nothing pending: nothing must be sent")
	}

	broadcast.queue(board.Pixel{X: 1, Y: 2, C: 3})
	broadcast.queue(board.Pixel{X: 1, Y: 2, C: 4}) // same pixel: the last one wins
	broadcast.flush()
	for _, c := range []chan []byte{byIP, byUser} {
		var msg struct {
			T string
			P []int
		}
		if err := json.Unmarshal(<-c, &msg); err != nil {
			t.Fatal(err)
		}
		if msg.T != "b" || !slices.Equal(msg.P, []int{1, 2, 4}) {
			t.Errorf("batch = %+v; want {b [1 2 4]}", msg)
		}
	}

	broadcast.unsubscribe(byIP)
	broadcast.queue(board.Pixel{X: 0, Y: 0, C: 1})
	broadcast.flush()
	if len(byIP) != 0 || len(byUser) != 1 {
		t.Error("an unsubscribed client receives nothing")
	}
}

func TestTrySendDropsWhenFull(t *testing.T) {
	c := make(chan []byte, 1)
	trySend(c, []byte("1"))
	trySend(c, []byte("2")) // full buffer: dropped, without blocking
	if got := string(<-c); got != "1" || len(c) != 0 {
		t.Errorf("got %q", got)
	}
}

func TestOnlineCountsVisitorsNotTabs(t *testing.T) {
	h := newHub()
	h.subscribe("u:1", func() {})
	h.subscribe("u:1", func() {}) // a second tab of the same account
	h.subscribe("1.2.3.4", func() {})
	if n := h.online(); n != 2 {
		t.Errorf("online = %d; want 2", n)
	}
}
