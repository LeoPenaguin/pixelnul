// Whole-board image, built in the browser from the chunks, and saved as a file.
import { fetchChunk, type Config } from './api'
import { packColors } from './colors'
import { chunkRange } from './engine/camera'
import { context2d } from './engine/canvas'
import { decodeChunk } from './engine/chunks'

// ponytail: ×4 = 5120 × 2880, near Safari's canvas limit (16.7 Mpx); a bigger world or scale needs tiled encoding.
export const IMAGE_SCALES = [1, 2, 3, 4]

/** « 2560 × 1440 »: the image size for a board of width × height at this scale. */
export const imageSize = (width: number, height: number, scale: number) =>
  `${String(width * scale)} × ${String(height * scale)}`

/** PNG of the board: lossless, so every pixel stays sharp. One board pixel = scale × scale image pixels.
 *  Rejects if a chunk cannot be loaded (no partial image). */
export async function boardImage(config: Config, scale = 1): Promise<Blob> {
  const { chunkSize: chunkSize, worldWidth: width, worldHeight: height } = config
  const palette = packColors(config.palette.flat())
  const canvas = new OffscreenCanvas(width, height)
  const ctx = context2d(canvas)
  const range = (half: number) => {
    const [first, last] = chunkRange(half, chunkSize)
    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  }
  const jobs = range(height / 2).flatMap((cy) =>
    range(width / 2).map(async (cx) => {
      const bytes = await fetchChunk(cx, cy)
      // putImageData clips the border chunks to the world.
      ctx.putImageData(decodeChunk(bytes, palette, chunkSize), cx * chunkSize + width / 2, cy * chunkSize + height / 2)
    }),
  )
  await Promise.all(jobs)
  const out = new OffscreenCanvas(width * scale, height * scale)
  const outCtx = context2d(out)
  outCtx.imageSmoothingEnabled = false // square pixels, not blurred ones
  outCtx.drawImage(canvas, 0, 0, width * scale, height * scale)
  return out.convertToBlob({ type: 'image/png' })
}

/** Downloads the board image, named after today's date. */
export async function downloadBoard(config: Config, scale: number, now = new Date()) {
  saveFile(await boardImage(config, scale), `pixels-${now.toISOString().slice(0, 10)}.png`)
}

/** Saves a file through the browser's download. */
export function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(link.href)
  }, 1000) // after the browser has started the download
}
