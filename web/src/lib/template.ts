// Template: an image of the player's choice over the board, a guide to paint by. Only in this browser: nothing is sent.

import { hexToRgb } from './colors'
import { saveFile } from './download'
import type { Box, Point } from './engine/camera'
import { context2d } from './engine/canvas'
import { nearestColor, pictureCanvas, readImage, type Picture } from './picture'

/** x, y: the top-left pixel. `placing`: being positioned, a click on the board moves it instead of painting. */
export type Template = { picture: Picture; x: number; y: number; placing: boolean; hidden: boolean }
/** What the player changes; a new width resizes the picture from the image first chosen. */
export type TemplateChange = Partial<Pick<Template, 'x' | 'y' | 'placing' | 'hidden'> & { width: number }>

const KEY = 'pixels:template'

/** `src` resized to `width` pixels wide (proportions kept), each pixel in the nearest palette colour; mostly
 *  transparent pixels stay transparent. */
export function pixelate(src: Picture, width: number, palette: string[]): Picture {
  const height = Math.max(1, Math.round((src.height * width) / src.width))
  const ctx = context2d(new OffscreenCanvas(width, height))
  ctx.imageSmoothingEnabled = width < src.width // shrinking averages the pixels; growing keeps them square
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(pictureCanvas(src), 0, 0, width, height)
  const image = ctx.getImageData(0, 0, width, height)
  const rgbPalette = palette.map(hexToRgb)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) data[i + 3] = 0
    else data.set([...rgbPalette[nearestColor(rgbPalette, data[i], data[i + 1], data[i + 2])], 255], i)
  }
  return image
}

/** The picture at `cells` times its size, each pixel kept only in the top-left cell of its cells × cells square.
 *  Drawn at the picture's size and shifted by (1 - 1 / cells) / 2 pixel, each pixel is a dot 1 / cells wide in its
 *  middle: the board shows around it. */
export function dots(picture: Picture, cells: number): Picture {
  const width = picture.width * cells
  const data = new Uint8ClampedArray(width * picture.height * cells * 4)
  for (let y = 0; y < picture.height; y++)
    for (let x = 0; x < picture.width; x++) {
      const i = (y * picture.width + x) * 4
      data.set(picture.data.subarray(i, i + 4), (y * cells * width + x * cells) * 4)
    }
  return { data, width, height: picture.height * cells }
}

/** The width after « − » (dir -1) or « + » (dir 1): the next round scale against the original image (¼, ⅓, ½, then
 *  whole numbers), so pixel art keeps whole pixels. Below ¼ (a photo brought down to the board) or where no round
 *  scale is left, a tenth. */
export function stepWidth(width: number, sourceWidth: number, dir: 1 | -1): number {
  const tenth =
    dir > 0 ? Math.max(width + 1, Math.round(width * 1.1)) : Math.max(1, Math.min(width - 1, Math.round(width / 1.1)))
  const ratio = width / sourceWidth
  if (ratio < 1 / 4) return tenth
  const scales = [1 / 4, 1 / 3, 1 / 2, ...Array.from({ length: Math.ceil(ratio) + 1 }, (_, i) => i + 1)]
  const widths = scales.map((scale) => Math.round(sourceWidth * scale))
  return (dir > 0 ? widths.find((x) => x > width) : widths.findLast((x) => x < width && x >= 1)) ?? tenth
}

/** Top-left pixel that keeps box on a board of 2·half.x × 2·half.y centred on 0, 0; a box bigger than the board is
 *  pinned to its top-left edge. */
export const onBoard = ({ x, y, w, h }: Box, half: Point) => ({
  x: Math.max(-half.x, Math.min(x, half.x - w)),
  y: Math.max(-half.y, Math.min(y, half.y - Math.round(h))),
})

/** Hex colour the template wants at board pixel p, or null where it has none (outside it, transparent, hidden). */
export function templateColor(template: Template, pixel: { x: number; y: number }): string | null {
  const [x, y] = [pixel.x - template.x, pixel.y - template.y]
  const { data, width, height } = template.picture
  if (template.hidden || x < 0 || y < 0 || x >= width || y >= height) return null
  const i = (y * width + x) * 4
  if (!data[i + 3]) return null
  return `#${[...data.subarray(i, i + 3)].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** The picture as a PNG data URL: stored, or shown as an image. */
export function pngUrl(picture: Picture) {
  const c = document.createElement('canvas')
  c.width = picture.width
  c.height = picture.height
  context2d(c).putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0)
  return c.toDataURL()
}

/** Remembers the template in this browser (as a PNG: a few kB); null forgets it. */
export function saveTemplate(template: Template | null) {
  try {
    if (!template) {
      localStorage.removeItem(KEY)
      return
    }
    localStorage.setItem(
      KEY,
      JSON.stringify({
        x: template.x,
        y: template.y,
        placing: template.placing,
        hidden: template.hidden,
        png: pngUrl(template.picture),
      }),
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
    const image = await readImage(new Blob([bytes]))
    const picture = pixelate(image, image.width, palette)
    return { picture, x: saved.x, y: saved.y, placing: saved.placing, hidden: saved.hidden }
  } catch {
    return null
  }
}

const SHARE_WIDTH = 1000 // image px at least, so the picture is not a speck in a chat; whole multiples keep it sharp

/** « pixelnul-modele-x30-y7-l16.png »: the shared file carries where to lay the template, read back by `sharedPlace`. */
export const shareName = (template: Template) =>
  `pixelnul-modele-x${String(template.x)}-y${String(template.y)}-l${String(template.picture.width)}.png`

/** Position and width from a shared file's name, or null for any other name. */
export function sharedPlace(name: string): { x: number; y: number; width: number } | null {
  const match = /pixelnul-modele-x(-?\d+)-y(-?\d+)-l(\d+)/.exec(name)
  return match ? { x: Number(match[1]), y: Number(match[2]), width: Number(match[3]) } : null
}

/** Shares the template: the system share sheet with the image (blown up, square pixels) and where to lay it; where
 *  files cannot be shared (desktop Firefox), downloads the image and copies the text. Resolves to what to announce,
 *  or null when the player closed the share sheet. */
export async function shareTemplate(template: Template, site: string): Promise<string | null> {
  const { width, height } = template.picture
  const scale = Math.ceil(SHARE_WIDTH / width)
  const out = new OffscreenCanvas(width * scale, height * scale)
  const ctx = context2d(out)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(pictureCanvas(template.picture), 0, 0, out.width, out.height)
  const file = new File([await out.convertToBlob({ type: 'image/png' })], shareName(template), { type: 'image/png' })
  const text = `Modèle pixelnul : x ${String(template.x)}, y ${String(template.y)}, largeur ${String(width)} · ${site}`
  if ('canShare' in navigator && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return null
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null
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
