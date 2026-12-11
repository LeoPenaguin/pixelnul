package board

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func decodePNG(t *testing.T, data []byte) image.Image {
	t.Helper()
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	return img
}

const (
	worldWidth  = 640
	worldHeight = 360
)

func TestPNGDrawsTheWholeWorld(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	_ = store.Paint(ctx, Pixel{-worldWidth / 2, -worldHeight / 2, 5}, 1, "")    // top-left corner: black
	_ = store.Paint(ctx, Pixel{worldWidth/2 - 1, worldHeight/2 - 1, 14}, 1, "") // bottom-right corner: red
	// Left by a former, larger world in a border chunk: outside, not drawn.
	id, off := Locate(-worldWidth/2-1, 0)
	_ = mini.Set(key("chunk:"+id), strings.Repeat("\x05", int(off)+1))
	// A byte that is not a palette colour (corruption) at (1, 1): drawn white.
	id, off = Locate(1, 1)
	_ = mini.Set(key("chunk:"+id), strings.Repeat("\x00", int(off))+"\xff")

	data, err := store.PNG(ctx)
	if err != nil {
		t.Fatal(err)
	}
	img := decodePNG(t, data)
	if b := img.Bounds(); b.Dx() != worldWidth || b.Dy() != worldHeight {
		t.Fatalf("size = %v; want the world", b)
	}
	rgb := func(x, y int) color.RGBA {
		c, _ := color.RGBAModel.Convert(img.At(x+worldWidth/2, y+worldHeight/2)).(color.RGBA)
		return c
	}
	white := color.RGBA{255, 255, 255, 255}
	for _, c := range []struct {
		x, y int
		want color.RGBA
	}{
		{-worldWidth / 2, -worldHeight / 2, color.RGBA{0, 0, 0, 255}},
		{worldWidth/2 - 1, worldHeight/2 - 1, color.RGBA{0xE5, 0x25, 0x21, 255}},
		{-worldWidth / 2, 0, white}, // the world's left edge, right of the hidden pixel
		{1, 1, white},
		{0, 0, white},
	} {
		if got := rgb(c.x, c.y); got != c.want {
			t.Errorf("(%d, %d) = %v; want %v", c.x, c.y, got, c.want)
		}
	}

	mini.Close()
	if _, err := store.PNG(ctx); err == nil {
		t.Error("Redis down: want an error")
	}
}
