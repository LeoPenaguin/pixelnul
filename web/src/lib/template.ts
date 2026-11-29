// Template: an image of the player's choice over the board, a guide to paint by. Only in this browser: nothing is sent.

import { hexToRgb } from './colors'
import { context2d } from './engine/canvas'
import { nearestColor, readImage, type Picture } from './stamp'

/** x, y: the top-left pixel. `placing`: being positioned, a click on the board moves it instead of painting. */
export type Template = { picture: Picture; x: number; y: number; placing: boolean; hidden: boolean }
/** What the player changes; a new width resizes the picture from the image first chosen. */
export type TemplateChange = Partial<Pick<Template, 'x' | 'y' | 'placing' | 'hidden'> & { width: number }>

const KEY = 'pixels:template'

/** `src` resized to `width` pixels wide (proportions kept), each pixel in the nearest palette colour; mostly
 *  transparent pixels stay transparent. */
export function pixelate(src: Picture, width: number, palette: string[]): Picture {
  const height = Math.max(1, Math.round((src.height * width) / src.width))
  const from = new OffscreenCanvas(src.width, src.height)
  context2d(from).putImageData(new ImageData(src.data, src.width, src.height), 0, 0)
  const ctx = context2d(new OffscreenCanvas(width, height))
  ctx.imageSmoothingEnabled = width < src.width // shrinking averages the pixels; growing keeps them square
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(from, 0, 0, width, height)
  const img = ctx.getImageData(0, 0, width, height)
  const pal = palette.map(hexToRgb)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) d[i + 3] = 0
    else d.set([...pal[nearestColor(pal, d[i], d[i + 1], d[i + 2])], 255], i)
  }
  return img
}

/** The picture at `cells` times its size, each pixel kept only in the top-left cell of its cells × cells square.
 *  Drawn at the picture's size and shifted by (1 - 1 / cells) / 2 pixel, each pixel is a dot 1 / cells wide in its
 *  middle: the board shows around it. */
export function dots(p: Picture, cells: number): Picture {
  const w = p.width * cells
  const data = new Uint8ClampedArray(w * p.height * cells * 4)
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * 4
      data.set(p.data.subarray(i, i + 4), (y * cells * w + x * cells) * 4)
    }
  return { data, width: w, height: p.height * cells }
}

/** Hex colour the template wants at board pixel p, or null where it has none (outside it, transparent, hidden). */
export function templateColor(t: Template, p: { x: number; y: number }): string | null {
  const [x, y] = [p.x - t.x, p.y - t.y]
  const { data, width, height } = t.picture
  if (t.hidden || x < 0 || y < 0 || x >= width || y >= height) return null
  const i = (y * width + x) * 4
  if (!data[i + 3]) return null
  return `#${[...data.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** Remembers the template in this browser (as a PNG: a few kB); null forgets it. */
export function saveTemplate(t: Template | null) {
  try {
    if (!t) {
      localStorage.removeItem(KEY)
      return
    }
    const c = document.createElement('canvas')
    c.width = t.picture.width
    c.height = t.picture.height
    context2d(c).putImageData(new ImageData(t.picture.data, c.width, c.height), 0, 0)
    localStorage.setItem(
      KEY,
      JSON.stringify({ x: t.x, y: t.y, placing: t.placing, hidden: t.hidden, png: c.toDataURL() }),
    )
  } catch {
    // storage blocked or full: the template lasts for this visit only
  }
}

/** The template remembered in this browser, or null (none, or unreadable). Its colours are snapped back to the
 *  palette: decoding the PNG may shift them a little (colour management). */
export async function loadTemplate(palette: string[]): Promise<Template | null> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as
      (Omit<Template, 'picture'> & { png: string }) | null
    if (!saved) return null
    const bytes = Uint8Array.from(atob(saved.png.slice(saved.png.indexOf(',') + 1)), (ch) => ch.charCodeAt(0))
    const img = await readImage(new Blob([bytes]))
    const picture = pixelate(img, img.width, palette)
    return { picture, x: saved.x, y: saved.y, placing: saved.placing, hidden: saved.hidden }
  } catch {
    return null
  }
}
