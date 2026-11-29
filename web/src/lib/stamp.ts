// Moderation: images and zones laid on the board with the admin fill, one rectangle at a time.

import { fillRect } from './api'
import { hexToRgb, type Rgb } from './colors'
import type { Rect } from './engine/camera'
import { context2d } from './engine/canvas'

export type Picture = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }
export type Block = { x0: number; y0: number; x1: number; y1: number; c: number } // corners included

/** Decodes an image file (rejects when it is not one). */
export async function readImage(file: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(file)
  const ctx = context2d(new OffscreenCanvas(bitmap.width, bitmap.height))
  ctx.drawImage(bitmap, 0, 0)
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
}

/** Index of the palette colour closest to r, g, b. */
export function nearestColor(pal: Rgb[], r: number, g: number, b: number) {
  let best = 0
  let dist = Infinity
  pal.forEach(([pr, pg, pb], c) => {
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
    if (d < dist) [best, dist] = [c, d]
  })
  return best
}

/** The image's opaque pixels, relative to its top-left corner, in the nearest palette colour, grouped into
 *  rectangles: runs of one colour along a row, stacked when the next row repeats them. Transparent pixels are
 *  left out: the board shows through. */
export function toBlocks(img: Picture, palette: string[]): Block[] {
  const pal = palette.map(hexToRgb)
  const blocks: Block[] = []
  let open = new Map<string, Block>() // the previous row's runs, by x0, x1, c: the next row may extend them
  for (let y = 0; y < img.height; y++) {
    const row: Block[] = []
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4
      if (img.data[i + 3] < 128) continue
      const c = nearestColor(pal, img.data[i], img.data[i + 1], img.data[i + 2])
      const last = row.at(-1)
      if (last?.x1 === x - 1 && last.c === c) last.x1 = x
      else row.push({ x0: x, y0: y, x1: x, y1: y, c })
    }
    const next = new Map<string, Block>()
    for (const r of row) {
      const key = `${String(r.x0)},${String(r.x1)},${String(r.c)}`
      const above = open.get(key)
      if (above) above.y1 = y
      else blocks.push(r)
      next.set(key, above ?? r)
    }
    open = next
  }
  return blocks
}

/** Lays a picture centred on x, y, one fill per block. `half`: half the world's size. Resolves to a refusal (the
 *  first one stops there), or null once laid. */
export async function layPicture(
  img: Picture,
  x: number,
  y: number,
  half: { w: number; h: number },
  palette: string[],
): Promise<string | null> {
  const left = x - Math.floor(img.width / 2)
  const top = y - Math.floor(img.height / 2)
  if (left < -half.w || top < -half.h || left + img.width > half.w || top + img.height > half.h)
    return 'Ça dépasse de la toile'
  for (const b of toBlocks(img, palette)) {
    const refusal = await fillRect(left + b.x0, top + b.y0, left + b.x1, top + b.y1, b.c)
    if (refusal) return refusal
  }
  return null
}

/** Fills the zones one by one in colour c; `onleft` gets the zones still to fill after each one. Resolves to a
 *  refusal (the first one stops there), or null once all are filled. */
export async function fillZones(rects: Rect[], c: number, onleft: (left: Rect[]) => void): Promise<string | null> {
  for (const [i, r] of rects.entries()) {
    const refusal = await fillRect(r.x0, r.y0, r.x1, r.y1, c)
    if (refusal) return refusal
    onleft(rects.slice(i + 1))
  }
  return null
}
