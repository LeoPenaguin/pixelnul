// Template: an image of the player's choice over the board, a guide to paint by. Only in this browser: nothing is sent.

import { hexToRgb } from './colors'
import { saveFile } from './download'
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

/** The width after « − » (dir -1) or « + » (dir 1): the next round scale against the original image (¼, ⅓, ½, then
 *  whole numbers), so pixel art keeps whole pixels. Below ¼ (a photo brought down to the board) or where no round
 *  scale is left, a tenth. */
export function stepWidth(w: number, sourceWidth: number, dir: 1 | -1): number {
  const tenth = dir > 0 ? Math.max(w + 1, Math.round(w * 1.1)) : Math.max(1, Math.min(w - 1, Math.round(w / 1.1)))
  const k = w / sourceWidth
  if (k < 1 / 4) return tenth
  const scales = [1 / 4, 1 / 3, 1 / 2, ...Array.from({ length: Math.ceil(k) + 1 }, (_, i) => i + 1)]
  const widths = scales.map((s) => Math.round(sourceWidth * s))
  return (dir > 0 ? widths.find((x) => x > w) : widths.findLast((x) => x < w && x >= 1)) ?? tenth
}

/** Top-left pixel that keeps a w × h template on a board of 2·halfW × 2·halfH centred on 0, 0; one bigger than the
 *  board is pinned to its top-left edge. */
export const onBoard = (x: number, y: number, w: number, h: number, halfW: number, halfH: number) => ({
  x: Math.max(-halfW, Math.min(x, halfW - w)),
  y: Math.max(-halfH, Math.min(y, halfH - Math.round(h))),
})

/** Hex colour the template wants at board pixel p, or null where it has none (outside it, transparent, hidden). */
export function templateColor(t: Template, p: { x: number; y: number }): string | null {
  const [x, y] = [p.x - t.x, p.y - t.y]
  const { data, width, height } = t.picture
  if (t.hidden || x < 0 || y < 0 || x >= width || y >= height) return null
  const i = (y * width + x) * 4
  if (!data[i + 3]) return null
  return `#${[...data.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** The picture as a PNG data URL: stored, or shown as an image. */
export function pngUrl(p: Picture) {
  const c = document.createElement('canvas')
  c.width = p.width
  c.height = p.height
  context2d(c).putImageData(new ImageData(p.data, p.width, p.height), 0, 0)
  return c.toDataURL()
}

/** Remembers the template in this browser (as a PNG: a few kB); null forgets it. */
export function saveTemplate(t: Template | null) {
  try {
    if (!t) {
      localStorage.removeItem(KEY)
      return
    }
    localStorage.setItem(
      KEY,
      JSON.stringify({ x: t.x, y: t.y, placing: t.placing, hidden: t.hidden, png: pngUrl(t.picture) }),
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

const SHARE_WIDTH = 1000 // image px at least, so the picture is not a speck in a chat; whole multiples keep it sharp

/** « pixelnul-modele-x30-y7-l16.png »: the shared file carries where to lay the template, read back by `sharedPlace`. */
export const shareName = (t: Template) =>
  `pixelnul-modele-x${String(t.x)}-y${String(t.y)}-l${String(t.picture.width)}.png`

/** Position and width from a shared file's name, or null for any other name. */
export function sharedPlace(name: string): { x: number; y: number; width: number } | null {
  const m = /pixelnul-modele-x(-?\d+)-y(-?\d+)-l(\d+)/.exec(name)
  return m ? { x: Number(m[1]), y: Number(m[2]), width: Number(m[3]) } : null
}

/** Shares the template: the system share sheet with the image (blown up, square pixels) and where to lay it; where
 *  files cannot be shared (desktop Firefox), downloads the image and copies the text. Resolves to what to announce,
 *  or null when the player closed the share sheet. */
export async function shareTemplate(t: Template, site: string): Promise<string | null> {
  const { width, height } = t.picture
  const scale = Math.ceil(SHARE_WIDTH / width)
  const from = new OffscreenCanvas(width, height)
  context2d(from).putImageData(new ImageData(t.picture.data, width, height), 0, 0)
  const out = new OffscreenCanvas(width * scale, height * scale)
  const ctx = context2d(out)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(from, 0, 0, out.width, out.height)
  const file = new File([await out.convertToBlob({ type: 'image/png' })], shareName(t), { type: 'image/png' })
  const text = `Modèle pixelnul : x ${String(t.x)}, y ${String(t.y)}, largeur ${String(width)} · ${site}`
  if ('canShare' in navigator && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return null
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null
      // refused (no user gesture left, policy): fall back to the download
    }
  }
  saveFile(file, file.name)
  try {
    await navigator.clipboard.writeText(text)
    return 'Image du modèle téléchargée, position copiée'
  } catch {
    return 'Image du modèle téléchargée'
  }
}
