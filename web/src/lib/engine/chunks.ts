// Chunk cache: loading from the server, decoding to images, live pixels.
import { fetchChunk, type Config } from '../api'
import { packColors } from '../colors'
import { chunkRange, type Point } from './camera'
import { context2d } from './canvas'

/** Server bytes (1 byte = colour index) → image. Missing or unknown bytes = colour 0.
 *  `palette`: from packColors, one 32-bit write per pixel. */
export function decodeChunk(bytes: Uint8Array, palette: Uint32Array, size: number): ImageData {
  const image = new ImageData(size, size)
  const pixels = new Uint32Array(image.data.buffer)
  pixels.fill(palette[0])
  const count = Math.min(bytes.length, pixels.length)
  for (let i = 0; i < count; i++) if (bytes[i] < palette.length) pixels[i] = palette[bytes[i]]
  return image
}

const RETRY_MS = 2000

type Pending = [x: number, y: number, c: number][]
/** `canvas`: the image shown, once loaded. `pending`: a load in progress, with the live pixels to replay on its result. */
type Entry = { cx: number; cy: number; canvas?: OffscreenCanvas; pending?: Pending }

export class Chunks {
  private entries = new Map<string, Entry>()
  private colors: string[]
  private palette: Uint32Array
  private shift: number

  /** `changed`: a chunk arrived or changed, a redraw is needed. */
  constructor(
    private config: Config,
    private changed: () => void,
  ) {
    this.colors = config.palette.flat()
    this.palette = packColors(this.colors)
    this.shift = Math.log2(config.chunkSize)
  }

  get size() {
    return this.entries.size
  }

  key = (cx: number, cy: number) => `${String(cx)}:${String(cy)}`

  /** The chunk image if ready; otherwise starts loading it (once). */
  get(cx: number, cy: number): OffscreenCanvas | undefined {
    const entry = this.entries.get(this.key(cx, cy))
    if (!entry) void this.load(cx, cy)
    return entry?.canvas
  }

  /** A live pixel. Chunk loading: also applied to its new image on arrival. Never requested: ignored, it will be
   *  right when loaded. */
  setPixel(x: number, y: number, c: number) {
    const entry = this.entries.get(this.key(x >> this.shift, y >> this.shift))
    entry?.pending?.push([x, y, c])
    if (!entry?.canvas) return
    const ctx = context2d(entry.canvas)
    ctx.fillStyle = this.colors[c]
    const mask = this.config.chunkSize - 1
    ctx.fillRect(x & mask, y & mask, 1, 1)
    this.changed()
  }

  /** Draws the ready chunks covering area [a, b] (world coordinates) and loads the others.
   *  Border chunks stick out of the world: drawing is clipped to it. */
  draw(ctx: CanvasRenderingContext2D, from: Point, to: Point) {
    const chunkSize = this.config.chunkSize
    const half = { x: this.config.worldWidth / 2, y: this.config.worldHeight / 2 }
    ctx.save()
    ctx.beginPath()
    ctx.rect(-half.x, -half.y, 2 * half.x, 2 * half.y)
    ctx.clip()
    const range = (lo: number, hi: number, halfLength: number) => {
      const [first, last] = chunkRange(halfLength, chunkSize)
      return [Math.max(Math.floor(lo / chunkSize), first), Math.min(Math.floor(hi / chunkSize), last)]
    }
    const [cx0, cx1] = range(from.x, to.x, half.x)
    const [cy0, cy1] = range(from.y, to.y, half.y)
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.get(cx, cy)
        if (c) ctx.drawImage(c, cx * chunkSize, cy * chunkSize)
      }
    }
    ctx.restore()
  }

  /** Loads every chunk again (pixels may have been missed while not connected), each one shown as it was until its
   *  new image arrives: nothing blinks. `at`: only the chunk holding that pixel, if shown (a pixel drawn ahead of the
   *  server turned out refused). */
  reload(at?: Point) {
    const entries = at ? [this.entries.get(this.key(at.x >> this.shift, at.y >> this.shift))] : this.entries.values()
    for (const entry of entries) if (entry) void this.load(entry.cx, entry.cy)
  }

  private async load(cx: number, cy: number) {
    const key = this.key(cx, cy)
    const entry = this.entries.get(key) ?? { cx, cy }
    const pending: Pending = []
    entry.pending = pending
    this.entries.set(key, entry)
    try {
      const bytes = await fetchChunk(cx, cy)
      if (entry.pending !== pending) return // a newer load took over
      const chunkSize = this.config.chunkSize
      const canvas = new OffscreenCanvas(chunkSize, chunkSize)
      context2d(canvas).putImageData(decodeChunk(bytes, this.palette, chunkSize), 0, 0)
      entry.canvas = canvas
      entry.pending = undefined
      for (const [x, y, c] of pending) this.setPixel(x, y, c)
      this.changed()
    } catch {
      if (entry.pending !== pending) return
      entry.pending = undefined
      if (entry.canvas)
        setTimeout(() => void this.load(cx, cy), RETRY_MS) // still shown: tried again in place
      else {
        this.entries.delete(key)
        setTimeout(this.changed, RETRY_MS) // retry on the next render
      }
    }
  }
}
