// Pictures: decoded images as RGBA pixels, shared by the template and the moderation stamps.

import type { Rgb } from './colors'
import { context2d } from './engine/canvas'

export type Picture = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }

/** Decodes an image file (rejects when it is not one). */
export async function readImage(file: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(file)
  const ctx = context2d(new OffscreenCanvas(bitmap.width, bitmap.height))
  ctx.drawImage(bitmap, 0, 0)
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
}

/** The picture on a canvas of its size, to be drawn scaled. */
export function pictureCanvas(picture: Picture) {
  const c = new OffscreenCanvas(picture.width, picture.height)
  context2d(c).putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0)
  return c
}

/** Index of the palette colour closest to r, g, b. */
export function nearestColor(palette: Rgb[], red: number, green: number, blue: number) {
  let best = 0
  let dist = Infinity
  palette.forEach(([paletteRed, paletteGreen, paletteBlue], c) => {
    const distance = (red - paletteRed) ** 2 + (green - paletteGreen) ** 2 + (blue - paletteBlue) ** 2
    if (distance < dist) [best, dist] = [c, distance]
  })
  return best
}
