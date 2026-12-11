package board

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strconv"

	"github.com/redis/go-redis/v9"
)

// pngPalette is Palette as image colours, in index order.
var pngPalette = func() color.Palette {
	p := make(color.Palette, len(Palette))
	for i, hex := range Palette {
		v, _ := strconv.ParseUint(hex[1:], 16, 32) // "#RRGGBB", checked by the palette tests
		p[i] = color.RGBA{uint8(v >> 16), uint8(v >> 8), uint8(v), 255}
	}
	return p
}()

// PNG draws the whole board, one image pixel per board pixel, top-left = (-Width/2, -Height/2).
// A byte that is not a palette colour (corruption) is drawn white.
func (s *Store) PNG(ctx context.Context) ([]byte, error) {
	type chunk struct {
		cx, cy int
		data   *redis.StringCmd
	}
	var chunks []chunk
	pipe := s.rdb.Pipeline()
	s.size.chunks(func(cx, cy int) {
		chunks = append(chunks, chunk{cx, cy, pipe.Get(ctx, s.key("chunk:"+ChunkID(cx, cy)))})
	})
	if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
		return nil, err
	}
	img := image.NewPaletted(image.Rect(0, 0, s.size.Width, s.size.Height), pngPalette)
	for _, c := range chunks {
		for off, b := range []byte(c.data.Val()) {
			if x, y, ok := s.size.chunkPixel(c.cx, c.cy, off); ok && int(b) < len(Palette) {
				img.Pix[(y+s.size.Height/2)*img.Stride+x+s.size.Width/2] = b
			}
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img) // into memory, a valid image: cannot fail
	return buf.Bytes(), nil
}
