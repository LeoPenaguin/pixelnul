// Moderation: images and zones laid on the board with the admin fill, one rectangle at a time.

import { fillRect } from './api'
import { hexToRgb, type Rgb } from './colors'
import type { Point, Rect } from './engine/camera'
import { nearestColor, type Picture } from './picture'

export type Block = { x0: number; y0: number; x1: number; y1: number; c: number } // corners included

/** The image's opaque pixels, relative to its top-left corner, in the nearest palette colour, grouped into
 *  rectangles: runs of one colour along a row, stacked when the next row repeats them. Transparent pixels are
 *  left out: the board shows through. */
export function toBlocks(image: Picture, palette: string[]): Block[] {
  const rgbPalette = palette.map(hexToRgb)
  const blocks: Block[] = []
  let open = new Map<string, Block>() // the previous row's runs, by x0, x1, c: the next row may extend them
  for (let y = 0; y < image.height; y++) {
    const next = new Map<string, Block>()
    for (const run of rowRuns(image, y, rgbPalette)) {
      const key = `${String(run.x0)},${String(run.x1)},${String(run.c)}`
      const above = open.get(key)
      if (above) above.y1 = y
      else blocks.push(run)
      next.set(key, above ?? run)
    }
    open = next
  }
  return blocks
}

/** Row y's opaque pixels as runs of one palette colour. */
function rowRuns(image: Picture, y: number, rgbPalette: Rgb[]): Block[] {
  const row: Block[] = []
  for (let x = 0; x < image.width; x++) {
    const i = (y * image.width + x) * 4
    if (image.data[i + 3] < 128) continue
    const c = nearestColor(rgbPalette, image.data[i], image.data[i + 1], image.data[i + 2])
    const last = row.at(-1)
    if (last?.x1 === x - 1 && last.c === c) last.x1 = x
    else row.push({ x0: x, y0: y, x1: x, y1: y, c })
  }
  return row
}

/** Lays a picture centred on `at`, one fill per block. `half`: half the world's size. Resolves to a refusal (the
 *  first one stops there), or null once laid. */
export async function layPicture(image: Picture, at: Point, half: Point, palette: string[]): Promise<string | null> {
  const left = at.x - Math.floor(image.width / 2)
  const top = at.y - Math.floor(image.height / 2)
  if (left < -half.x || top < -half.y || left + image.width > half.x || top + image.height > half.y)
    return 'Ça dépasse de la toile'
  for (const block of toBlocks(image, palette)) {
    const refusal = await fillRect(
      { x0: left + block.x0, y0: top + block.y0, x1: left + block.x1, y1: top + block.y1 },
      block.c,
    )
    if (refusal) return refusal
  }
  return null
}

/** Fills the zones one by one in colour c; `onleft` gets the zones still to fill after each one. Resolves to a
 *  refusal (the first one stops there), or null once all are filled. */
export async function fillZones(rects: Rect[], c: number, onleft: (left: Rect[]) => void): Promise<string | null> {
  for (const [i, rect] of rects.entries()) {
    const refusal = await fillRect(rect, c)
    if (refusal) return refusal
    onleft(rects.slice(i + 1))
  }
  return null
}
