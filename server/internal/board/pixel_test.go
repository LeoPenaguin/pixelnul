package board

import (
	"regexp"
	"testing"
)

func TestLocate(t *testing.T) {
	cases := []struct {
		x, y int
		id   string
		off  int64
	}{
		{0, 0, "0:0", 0},
		{255, 0, "0:0", 255},
		{256, 1, "1:0", 256},
		{-1, -1, "-1:-1", 255*256 + 255},
		{-256, -257, "-1:-2", 255 * 256},
	}
	for _, c := range cases {
		id, off := Locate(c.x, c.y)
		if id != c.id || off != c.off {
			t.Errorf("Locate(%d, %d) = %s, %d; want %s, %d", c.x, c.y, id, off, c.id, c.off)
		}
	}
}

func TestValid(t *testing.T) {
	valid := []Pixel{{-5, 7, 0}, {319, -180, len(Palette) - 1}, {-320, 179, 0}}
	invalid := []Pixel{{0, 0, len(Palette)}, {0, 0, -1}, {320, 0, 1}, {-321, 0, 1}, {0, 180, 1}, {0, -181, 1}}
	for _, p := range valid {
		if !p.Valid() {
			t.Errorf("%v should be valid", p)
		}
	}
	for _, p := range invalid {
		if p.Valid() {
			t.Errorf("%v should be invalid", p)
		}
	}
}

func TestChunkInWorld(t *testing.T) {
	// x in [-320, 320) → chunks -2..1 (border ones partly outside); y in [-180, 180) → chunks -1..0.
	if !ChunkInWorld(-2, -1) || !ChunkInWorld(1, 0) {
		t.Error("border chunks must be in the world")
	}
	if ChunkInWorld(-3, 0) || ChunkInWorld(2, 0) || ChunkInWorld(0, -2) || ChunkInWorld(0, 1) {
		t.Error("chunks past the edges must be outside the world")
	}
}

func TestParsePixel(t *testing.T) {
	for input, want := range map[string]bool{
		`{"x":-5,"y":7,"c":3}`:  true,
		`{}`:                    false,
		`{"x":1,"y":2}`:         false,
		`{"x":1,"c":2}`:         false,
		`{"y":1,"c":2}`:         false,
		`{"x":1.5,"y":2,"c":1}`: false,
		`{"x":1,"y":2,"c":99}`:  false,
		`nope`:                  false,
	} {
		if _, ok := ParsePixel([]byte(input)); ok != want {
			t.Errorf("ParsePixel(%s) = %v; want %v", input, ok, want)
		}
	}
	if p, _ := ParsePixel([]byte(`{"x":-5,"y":7,"c":3}`)); p != (Pixel{-5, 7, 3}) {
		t.Errorf("ParsePixel decoded %v", p)
	}
}

func TestPalette(t *testing.T) {
	if Palette[0] != "#FFFFFF" {
		t.Error("index 0 must stay white (never-painted pixel)")
	}
	if len(Palette) > 256 {
		t.Error("a pixel is stored in one byte: 256 colours at most")
	}
	hex := regexp.MustCompile(`^#[0-9A-F]{6}$`)
	for i, c := range Palette {
		if !hex.MatchString(c) {
			t.Errorf("colour %d = %q; want #RRGGBB in upper case", i, c)
		}
	}
}
