package board

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func newTestStore(t *testing.T) (*Store, *miniredis.Miniredis) {
	t.Helper()
	mr := miniredis.RunT(t)
	return NewStore(redis.NewClient(&redis.Options{Addr: mr.Addr(), MaxRetries: -1})), mr
}

func TestPaint(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	for i, c := range []int{5, 5, 7} {
		if err := store.Paint(ctx, Pixel{300, 1, c}, int64(i), ""); err != nil {
			t.Fatal(err)
		}
	}
	_, off := Locate(300, 1)
	if b, _ := mini.Get("chunk:1:0"); b[off] != 7 {
		t.Errorf("byte = %d; want 7", b[off])
	}
	if info, _ := store.Info(ctx, 300, 1); info.Changes != 3 {
		t.Errorf("changes = %d; want 3: repainting the same colour counts too", info.Changes)
	}
}

func TestPaintRemembersTheLastPainterAndTheDayTop(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	const day = 20_000 * dayMs
	_ = store.Paint(ctx, Pixel{1, 1, 3}, day+5, "u1")
	_ = store.Paint(ctx, Pixel{2, 1, 3}, day+6, "u1")
	_ = store.Paint(ctx, Pixel{2, 1, 4}, day+7, "u2")
	if info, _ := store.Info(ctx, 2, 1); info.User != "u2" {
		t.Errorf("last painter = %q; want u2", info.User)
	}
	_ = store.Paint(ctx, Pixel{2, 1, 5}, day+8, "")
	if info, _ := store.Info(ctx, 2, 1); info.User != "" {
		t.Errorf("repainted anonymously: last painter = %q; want none", info.User)
	}
	_ = store.Paint(ctx, Pixel{3, 1, 5}, day+dayMs, "u2") // tomorrow: another top
	st, _ := store.Stats(ctx, day+9)
	if len(st.Top) != 2 || st.Top[0] != (Score{"u1", 2}) || st.Top[1] != (Score{"u2", 1}) {
		t.Errorf("top = %+v; want u1 2, u2 1", st.Top)
	}
	if ttl := mini.TTL("top:20000"); ttl != 48*time.Hour {
		t.Errorf("top TTL = %v; want 2 days", ttl)
	}
}

func TestChunk(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	if data, err := store.Chunk(ctx, 0, 0); err != nil || data != nil {
		t.Errorf("never-painted chunk: %v, %v; want empty", data, err)
	}
	_ = mini.Set("chunk:-1:2", "\x00\x03")
	if data, err := store.Chunk(ctx, -1, 2); err != nil || string(data) != "\x00\x03" {
		t.Errorf("Chunk = %q, %v", data, err)
	}
	mini.Close()
	if _, err := store.Chunk(ctx, 0, 0); err == nil {
		t.Error("a Redis failure must be returned")
	}
}

func TestInfo(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()

	info, err := store.Info(ctx, -3, 4)
	if err != nil || info != (Info{X: -3, Y: 4}) {
		t.Errorf("never-painted pixel: %+v, %v", info, err)
	}

	_ = store.Paint(ctx, Pixel{-3, 4, 9}, 1234, "")
	_ = store.Paint(ctx, Pixel{-3, 4, 2}, 5678, "")
	info, err = store.Info(ctx, -3, 4)
	if err != nil || info.C != 2 || info.Changes != 2 || info.LastChange == nil || *info.LastChange != 5678 {
		t.Errorf("Info = %+v, %v; want colour 2, 2 changes, last at 5678", info, err)
	}

	mini.Close()
	if _, err := store.Info(ctx, 0, 0); err == nil {
		t.Error("a Redis failure must be returned")
	}
}

func TestHeat(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	if heat, err := store.Heat(ctx, 0, 0); err != nil || heat != nil {
		t.Errorf("never-painted chunk: %v, %v; want empty", heat, err)
	}
	for range 3 {
		_ = store.Paint(ctx, Pixel{1, 2, 5}, 0, "")
	}
	for range 300 { // capped at 255
		_ = store.Paint(ctx, Pixel{7, 0, 5}, 0, "")
	}
	heat, err := store.Heat(ctx, 0, 0)
	if _, off := Locate(1, 2); err != nil || len(heat) != ChunkSize*ChunkSize || heat[off] != 3 || heat[7] != 255 || heat[9] != 0 {
		t.Errorf("heat = %d bytes, %v", len(heat), err)
	}
	mini.Close()
	if _, err := store.Heat(ctx, 0, 0); err == nil {
		t.Error("a Redis failure must be returned")
	}
}

func TestStats(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	const now = 100*hourMs + 5

	stats, err := store.Stats(ctx, now)
	if err != nil || stats.Placed != 0 || stats.Painted != 0 || stats.Hottest != nil || stats.Colors[0] != WorldWidth*WorldHeight || len(stats.Hours) != 24 {
		t.Fatalf("empty world: %+v, %v", stats, err)
	}

	paint := func(x, y, c int, at int64) {
		t.Helper()
		if e := store.Paint(ctx, Pixel{x, y, c}, at, ""); e != nil {
			t.Fatal(e)
		}
	}
	paint(5, 5, 3, now)
	paint(5, 5, 4, now)  // same pixel: 2 changes, colour 4 now
	paint(-5, 1, 4, now) // tie candidates with 2 changes: (-5, 1) is above (5, 5)
	paint(-5, 1, 4, now)
	paint(9, 1, 2, now-2*hourMs) // 2 hours ago, tied with (-5, 1) on the same row but further right
	paint(9, 1, 2, now-2*hourMs)
	// Left by a former, larger world in a border chunk: outside the current one, ignored.
	id, off := Locate(-400, 0)
	_ = mini.Set("count:"+id, strings.Repeat("\x00\x00\x00\x32", int(off)+1))
	_ = mini.Set("chunk:"+id, strings.Repeat("\x03", int(off)+1))
	// A byte that is not a palette colour (corruption) at (256, -180): ignored.
	id, off = Locate(256, -180)
	_ = mini.Set("chunk:"+id, strings.Repeat("\x00", int(off))+"\xff")

	stats, err = store.Stats(ctx, now)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Placed != 6 || stats.Painted != 3 || *stats.Hottest != (Hot{-5, 1, 2, 4}) {
		t.Errorf("placed %d, painted %d, hottest %+v", stats.Placed, stats.Painted, stats.Hottest)
	}
	if stats.Colors[4] != 2 || stats.Colors[2] != 1 || stats.Colors[3] != 0 || stats.Colors[0] != WorldWidth*WorldHeight-3 {
		t.Errorf("colors = %v", stats.Colors[:5])
	}
	if stats.Hours[23] != 4 || stats.Hours[21] != 2 || stats.Hours[22] != 0 {
		t.Errorf("hours = %v", stats.Hours)
	}

	for _, v := range []struct {
		who string
		at  int64
	}{{"u:1", now}, {"u:1", now}, {"1.2.3.4", now}, {"u:2", now - dayMs}} { // the last one, yesterday
		if err := store.Visit(ctx, v.who, v.at); err != nil {
			t.Fatal(err)
		}
	}
	if stats, _ = store.Stats(ctx, now); stats.Visitors != 2 {
		t.Errorf("visitors = %d; want 2 (twice the same, once yesterday)", stats.Visitors)
	}

	mini.Close()
	if _, err := store.Stats(ctx, now); err == nil {
		t.Error("a Redis failure must be returned")
	}
}

func TestFill(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	_ = store.Paint(ctx, Pixel{-1, 0, 3}, 1, "u1")
	_ = store.Paint(ctx, Pixel{2, 0, 3}, 1, "u1")
	// Straddles chunks -1:-1, 0:-1, -1:0 and 0:0.
	if err := store.Fill(ctx, -2, -1, 1, 0, 5); err != nil {
		t.Fatal(err)
	}
	for _, p := range [][2]int{{-2, -1}, {1, -1}, {-1, 0}, {1, 0}} {
		if info, _ := store.Info(ctx, p[0], p[1]); info.C != 5 || info.Changes != 0 || info.LastChange != nil || info.User != "" {
			t.Errorf("%v = %+v; want colour 5 and no history", p, info)
		}
	}
	if heat, _ := store.Heat(ctx, -1, 0); len(heat) > 255 && heat[255] != 0 {
		t.Errorf("heat = %d; the heatmap must not show what was under the fill", heat[255])
	}
	if info, _ := store.Info(ctx, 2, 0); info.C != 3 || info.Changes != 1 {
		t.Errorf("outside the rectangle = %+v; want untouched", info)
	}
	mini.Close()
	if err := store.Fill(ctx, 0, 0, 0, 0, 1); err == nil {
		t.Error("Redis down: an error was expected")
	}
}

func TestPaintRefusesAnOverlongUserID(t *testing.T) {
	store, _ := newTestStore(t)
	if err := store.Paint(context.Background(), Pixel{0, 0, 1}, 1, strings.Repeat("u", PainterLen+1)); err == nil {
		t.Error("a user id longer than PainterLen must be refused: it would overwrite the next pixel's painter")
	}
	if err := store.Paint(context.Background(), Pixel{0, 0, 1}, 1, strings.Repeat("u", PainterLen)); err != nil {
		t.Error(err)
	}
	if info, _ := store.Info(context.Background(), 0, 0); info.User != strings.Repeat("u", PainterLen) {
		t.Errorf("painter = %q", info.User)
	}
}

func TestHeatRedisTypeError(t *testing.T) {
	s, mr := newTestStore(t)
	mr.HSet("count:0:0", "not", "a string")
	if _, err := s.Heat(context.Background(), 0, 0); err == nil {
		t.Error("a Redis error must be returned")
	}
}
