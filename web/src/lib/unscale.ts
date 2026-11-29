// Blown-up pixel art (a 64 × 64 sprite saved at 2000 × 2000, each of its pixels about 31 px wide) brought back to one
// pixel per pixel. After unfake.js (MIT, https://github.com/jenissimo/unfake.js): the grid of cells is read from where
// the colour changes, then each cell takes its dominant colour. The cell size may be fractional (2000 / 64 = 31.25):
// rounded to 31, the grid would drift by a whole cell every few.

import type { Picture } from './stamp'

/** One axis of the grid: a cell starts at offset + k × period, in source pixels. */
export type Axis = { period: number; offset: number }

const MIN_PERIOD = 1.5 // source pixels per cell: below that, the image is at its own size
const MIN_CELLS = 8 // per axis: fewer is not told apart from a picture's broad shapes
const MIN_COHERENCE = 0.3 // share of the colour changes that must fall on the grid (a photo's are everywhere)
const NEAR_PEAK = 0.8 // the lowest frequency this close to the strongest is the cell size, the others its harmonics

/** How much the colour changes from each pixel to the next along one axis, summed across the other: index i holds the
 *  change between i - 1 and i, where a cell would start. */
export function edgeProfile({ data, width, height }: Picture, alongX: boolean) {
  const profile = new Float64Array(alongX ? width : height)
  const back = alongX ? 4 : width * 4
  for (let y = alongX ? 0 : 1; y < height; y++)
    for (let x = alongX ? 1 : 0; x < width; x++) {
      const i = (y * width + x) * 4
      let d = 0
      for (let ch = 0; ch < 4; ch++) d += Math.abs(data[i + ch] - data[i + ch - back])
      profile[alongX ? x : y] += d
    }
  return profile
}

/** The profile's Fourier component at frequency f (cycles per pixel): its share of all the change (1: every change
 *  on a grid of period 1 / f), and the offset of that grid. */
export function component(profile: Float64Array, f: number) {
  let total = 0
  for (const v of profile) total += v
  const mean = total / profile.length
  const [c, s] = [Math.cos(2 * Math.PI * f), Math.sin(2 * Math.PI * f)]
  let [re, im, wr, wi] = [0, 0, 1, 0] // w = e^(-2πi f x), turned one step per pixel: no trigonometry in the loop
  for (const v of profile) {
    re += (v - mean) * wr
    im += (v - mean) * wi
    ;[wr, wi] = [wr * c + wi * s, wi * c - wr * s]
  }
  const period = 1 / f
  const offset = ((-Math.atan2(im, re) / (2 * Math.PI)) * period + period) % period
  return { coherence: total ? Math.hypot(re, im) / total : 0, offset }
}

/** The frequency of the cells along this profile, with its coherence, or null when no grid shows. Scanned finely
 *  enough to land on each peak (a quarter of its width), then refined around the one kept. */
export function fundamental(profile: Float64Array) {
  const n = profile.length
  const step = 1 / (4 * n)
  const freqs: number[] = []
  for (let f = MIN_CELLS / n; f <= 1 / MIN_PERIOD; f += step) freqs.push(f)
  const coh = [0, ...freqs.map((f) => component(profile, f).coherence), 0] // padded: the ends can be peaks
  const strongest = Math.max(...coh)
  if (strongest < MIN_COHERENCE) return null
  const k = coh.findIndex((v, i) => v >= NEAR_PEAK * strongest && v >= coh[i - 1] && v >= coh[i + 1])
  let best = { f: freqs[k - 1], coherence: coh[k] }
  for (let j = -8; j <= 8; j++) {
    const f = best.f + (j * step) / 8
    const { coherence } = component(profile, f)
    if (coherence > best.coherence) best = { f, coherence }
  }
  return best
}

/** The grid of a blown-up pixel art picture, or null when it is at its own size (or a photo, a smooth drawing).
 *  Each axis has its own cell size; one that shows no grid (stripes) takes the other's. */
export function detectGrid(p: Picture): { x: Axis; y: Axis } | null {
  const profiles = [edgeProfile(p, true), edgeProfile(p, false)]
  const [fx, fy] = profiles.map(fundamental)
  const found = fx ?? fy
  if (!found) return null
  const [x, y] = [fx, fy].map((a, i): Axis => {
    const { f } = a ?? found
    return { period: 1 / f, offset: component(profiles[i], f).offset }
  })
  return { x, y }
}

/** Starts of the cells whose centre lies in [0, len): one more than cells, the outer ones may lie outside. */
export function cellStarts({ period, offset }: Axis, len: number) {
  const first = Math.ceil(-offset / period - 0.5)
  const last = Math.ceil((len - offset) / period - 0.5) - 1
  return Array.from({ length: last - first + 2 }, (_, k) => offset + (first + k) * period)
}

/** Source pixels read for a cell starting at `start`: its middle half, away from the blur of its edges; at least
 *  one pixel, all inside [0, len). */
function middle(start: number, period: number, len: number) {
  const clamp = (v: number) => Math.min(len - 1, Math.max(0, v))
  const lo = Math.ceil(start + period / 4)
  return [clamp(lo), clamp(Math.max(lo, Math.ceil(start + (3 * period) / 4) - 1))]
}

/** The picture at one pixel per cell, each the dominant colour of its cell (colours a little apart, as JPEG leaves
 *  them, count as one, then averaged); transparent when most of the cell is. */
export function downscale(p: Picture, grid: { x: Axis; y: Axis }): Picture {
  const [xs, ys] = [cellStarts(grid.x, p.width), cellStarts(grid.y, p.height)]
  const [width, height] = [xs.length - 1, ys.length - 1]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let cy = 0; cy < height; cy++) {
    const [y0, y1] = middle(ys[cy], grid.y.period, p.height)
    for (let cx = 0; cx < width; cx++) {
      const [x0, x1] = middle(xs[cx], grid.x.period, p.width)
      const bins = new Map<number, number[]>() // r, g, b sums and count, by colour rounded to 16 levels
      let clear = 0
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = (y * p.width + x) * 4
          const [r, g, b, a] = p.data.subarray(i, i + 4)
          if (a < 128) {
            clear++
            continue
          }
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
          const bin = bins.get(key) ?? [0, 0, 0, 0]
          bins.set(key, [bin[0] + r, bin[1] + g, bin[2] + b, bin[3] + 1])
        }
      const top = [...bins.values()].reduce((a, b) => (b[3] > a[3] ? b : a), [0, 0, 0, 0])
      if (clear * 2 > (x1 - x0 + 1) * (y1 - y0 + 1)) continue // all clear included: no top colour then
      const n = top[3]
      data.set([top[0] / n, top[1] / n, top[2] / n, 255].map(Math.round), (cy * width + cx) * 4)
    }
  }
  return { data, width, height }
}

/** The picture at one pixel per cell when it is blown-up pixel art, or null when it already is at its own size. */
export function unscale(p: Picture): Picture | null {
  const grid = detectGrid(p)
  return grid && downscale(p, grid)
}
