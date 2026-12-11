// Package board describes a board (pixels, chunks, palette) and its Redis storage.
package board

import (
	"encoding/json"
	"slices"
	"strconv"
)

// Chunk geometry.
const (
	ChunkShift = 8 // a chunk is 2^8 = 256 pixels wide
	ChunkSize  = 1 << ChunkShift
)

// Size is a board's size. A board is centred on 0, 0: x in [-Width/2, Width/2), y in [-Height/2, Height/2).
// Edges do not fall on chunk boundaries: border chunks are partly outside.
// ponytail: centred like the public board, a small board touches four chunks and Redis allocates the
// ones above and left of 0, 0 almost whole (~4 MB for S instead of ~0.5 MB from 0, 0). Start new
// boards at 0, 0 (the front's `half` becomes bounds) when memory matters.
type Size struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Sizes are the board sizes on offer, all 16:9; L is the public board's.
var Sizes = map[string]Size{"S": {128, 72}, "M": {320, 180}, "L": {640, 360}}

// PaletteRows are displayed as-is by the front: neutrals, then light, vivid and dark rows aligned by hue
// (red, orange, yellow, green, turquoise, blue, purple, pink), then earth tones.
// A colour's index is its position once the rows are concatenated. Index 0 = white = never
// painted. Never reorder: bytes already in Redis point to these indexes. Append new colours.
var PaletteRows = [][]string{
	{"#FFFFFF", "#CDCDCD", "#9C9C9C", "#696969", "#373737", "#000000"},
	{"#FF8A80", "#FFA878", "#FFF3A3", "#A8E89A", "#A6EEF0", "#90C4FF", "#D4A8F5", "#FFB3D9"},
	{"#E52521", "#FF8A1F", "#FFE135", "#2ECC40", "#00B8B8", "#1F5BFF", "#8A2BE2", "#FF4FA3"},
	{"#7A1520", "#B8400C", "#7F8020", "#1E6B32", "#0A5F70", "#1E2F7A", "#5E1A6E", "#A3195B"},
	{"#EDCB9A", "#C9A06A", "#A0703F", "#6B4128", "#4E2408"},
}

// Palette holds every colour, flattened in index order.
var Palette = slices.Concat(PaletteRows...)

// Pixel is a world position and a palette colour index.
type Pixel struct {
	X int `json:"x"`
	Y int `json:"y"`
	C int `json:"c"`
}

// ParsePixel decodes a pixel sent by a client. All three fields are required (`{}` must not
// mean "white pixel at 0, 0") and the pixel must be valid on a board of that size.
func (z Size) ParsePixel(data []byte) (Pixel, bool) {
	var m struct{ X, Y, C *int }
	if json.Unmarshal(data, &m) != nil || m.X == nil || m.Y == nil || m.C == nil {
		return Pixel{}, false
	}
	p := Pixel{*m.X, *m.Y, *m.C}
	return p, z.Valid(p)
}

// Contains reports whether the point lies on the board.
func (z Size) Contains(x, y int) bool {
	return x >= -z.Width/2 && x < z.Width/2 && y >= -z.Height/2 && y < z.Height/2
}

// Valid reports whether the pixel is on the board and uses a palette colour.
func (z Size) Valid(p Pixel) bool {
	return z.Contains(p.X, p.Y) && p.C >= 0 && p.C < len(Palette)
}

// HasChunk reports whether chunk (cx, cy) contains pixels of the board.
func (z Size) HasChunk(cx, cy int) bool {
	overlaps := func(c, size int) bool { return c*ChunkSize < size/2 && (c+1)*ChunkSize > -size/2 }
	return overlaps(cx, z.Width) && overlaps(cy, z.Height)
}

// ChunkID returns the "cx:cy" chunk identifier used in Redis keys.
func ChunkID(cx, cy int) string { return strconv.Itoa(cx) + ":" + strconv.Itoa(cy) }

// chunks calls f for every chunk that overlaps the board, row by row.
func (z Size) chunks(f func(cx, cy int)) {
	for cy := (-z.Height / 2) >> ChunkShift; cy <= (z.Height/2-1)>>ChunkShift; cy++ {
		for cx := (-z.Width / 2) >> ChunkShift; cx <= (z.Width/2-1)>>ChunkShift; cx++ {
			f(cx, cy)
		}
	}
}

// chunkPixel is the pixel at byte offset off of chunk (cx, cy); false if it lies outside the
// board (border chunks stick out of it).
func (z Size) chunkPixel(cx, cy, off int) (x, y int, ok bool) {
	x, y = cx*ChunkSize+off%ChunkSize, cy*ChunkSize+off/ChunkSize
	return x, y, z.Contains(x, y)
}

// Locate returns a pixel's chunk and its byte offset within that chunk.
// Arithmetic shifts round towards -∞: x = -1 lands in chunk -1, offset 255.
func Locate(x, y int) (id string, offset int64) {
	return ChunkID(x>>ChunkShift, y>>ChunkShift), int64((y&(ChunkSize-1))*ChunkSize + x&(ChunkSize-1))
}
