// Blown-up pixel art (a 64 × 64 sprite saved at 2000 × 2000, each of its pixels about 31 px wide) brought back to one
// pixel per pixel. After unfake.js (MIT, https://github.com/jenissimo/unfake.js): the grid of cells is read from where
// the colour changes, then each cell takes its dominant colour. The cell size may be fractional (2000 / 64 = 31.25):
// rounded to 31, the grid would drift by a whole cell every few.

import { area, type Rect } from './engine/camera'
import type { Picture } from './picture'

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
      let change = 0
      for (let ch = 0; ch < 4; ch++) change += Math.abs(data[i + ch] - data[i + ch - back])
      profile[alongX ? x : y] += change
    }
  return profile
}

/** The profile's Fourier component at frequency f (cycles per pixel): its share of all the change (1: every change
 *  on a grid of period 1 / f), and the offset of that grid. */
export function component(profile: Float64Array, frequency: number) {
  let total = 0
  for (const value of profile) total += value
  const mean = total / profile.length
  const [cosine, sine] = [Math.cos(2 * Math.PI * frequency), Math.sin(2 * Math.PI * frequency)]
  let [re, im, wr, wi] = [0, 0, 1, 0] // w = e^(-2πi f x), turned one step per pixel: no trigonometry in the loop
  for (const value of profile) {
    re += (value - mean) * wr
    im += (value - mean) * wi
    ;[wr, wi] = [wr * cosine + wi * sine, wi * cosine - wr * sine]
  }
  const period = 1 / frequency
  const offset = ((-Math.atan2(im, re) / (2 * Math.PI)) * period + period) % period
  return { coherence: total ? Math.hypot(re, im) / total : 0, offset }
}

/** The frequency of the cells along this profile, with its coherence, or null when no grid shows. Scanned finely
 *  enough to land on each peak (a quarter of its width), then refined around the one kept. */
export function fundamental(profile: Float64Array) {
  const length = profile.length
  const step = 1 / (4 * length)
  const freqs: number[] = []
  for (let frequency = MIN_CELLS / length; frequency <= 1 / MIN_PERIOD; frequency += step) freqs.push(frequency)
  const coh = [0, ...freqs.map((frequency) => component(profile, frequency).coherence), 0] // padded: the ends can be peaks
  const strongest = Math.max(...coh)
  if (strongest < MIN_COHERENCE) return null
  const peak = coh.findIndex((value, i) => value >= NEAR_PEAK * strongest && value >= coh[i - 1] && value >= coh[i + 1])
  let best = { f: freqs[peak - 1], coherence: coh[peak] }
  for (let tweak = -8; tweak <= 8; tweak++) {
    const frequency = best.f + (tweak * step) / 8
    const { coherence } = component(profile, frequency)
    if (coherence > best.coherence) best = { f: frequency, coherence }
  }
  return best
}

/** The grid of a blown-up pixel art picture, or null when it is at its own size (or a photo, a smooth drawing).
 *  Each axis has its own cell size; one that shows no grid (stripes) takes the other's. */
export function detectGrid(picture: Picture): { x: Axis; y: Axis } | null {
  const profiles = [edgeProfile(picture, true), edgeProfile(picture, false)]
  const [fx, fy] = profiles.map(fundamental)
  const found = fx ?? fy
  if (!found) return null
  const [x, y] = [fx, fy].map((fundamentalFound, i): Axis => {
    const { f } = fundamentalFound ?? found
    return { period: 1 / f, offset: component(profiles[i], f).offset }
  })
  return { x, y }
}

/** Starts of the cells whose centre lies in [0, len): one more than cells, the outer ones may lie outside. */
export function cellStarts({ period, offset }: Axis, len: number) {
  const first = Math.ceil(-offset / period - 0.5)
  const last = Math.ceil((len - offset) / period - 0.5) - 1
  return Array.from({ length: last - first + 2 }, (_, index) => offset + (first + index) * period)
}

/** Source pixels read for a cell starting at `start`: its middle half, away from the blur of its edges; at least
 *  one pixel, all inside [0, len). */
function middle(start: number, period: number, len: number) {
  const clamp = (value: number) => Math.min(len - 1, Math.max(0, value))
  const lo = Math.ceil(start + period / 4)
  return [clamp(lo), clamp(Math.max(lo, Math.ceil(start + (3 * period) / 4) - 1))]
}

/** The dominant colour of the pixels of p in r (colours a little apart, as JPEG leaves them, count as one, then
 *  averaged), as RGBA; null when most of them are transparent. */
function dominant(picture: Picture, rect: Rect): number[] | null {
  const bins = new Map<number, number[]>() // r, g, b sums and count, by colour rounded to 16 levels
  let clear = 0
  for (let y = rect.y0; y <= rect.y1; y++)
    for (let x = rect.x0; x <= rect.x1; x++) {
      const i = (y * picture.width + x) * 4
      const [red, green, blue, alpha] = picture.data.subarray(i, i + 4)
      if (alpha < 128) {
        clear++
        continue
      }
      const key = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4)
      const bin = bins.get(key) ?? [0, 0, 0, 0]
      bins.set(key, [bin[0] + red, bin[1] + green, bin[2] + blue, bin[3] + 1])
    }
  if (clear * 2 > area(rect)) return null // all clear included: no top colour then
  const top = [...bins.values()].reduce((best, bin) => (bin[3] > best[3] ? bin : best), [0, 0, 0, 0])
  const count = top[3]
  return [top[0] / count, top[1] / count, top[2] / count, 255].map(Math.round)
}

/** The picture at one pixel per cell, each the dominant colour of its cell; transparent when most of the cell is. */
export function downscale(picture: Picture, grid: { x: Axis; y: Axis }): Picture {
  const [xs, ys] = [cellStarts(grid.x, picture.width), cellStarts(grid.y, picture.height)]
  const [width, height] = [xs.length - 1, ys.length - 1]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let cy = 0; cy < height; cy++) {
    const [y0, y1] = middle(ys[cy], grid.y.period, picture.height)
    for (let cx = 0; cx < width; cx++) {
      const [x0, x1] = middle(xs[cx], grid.x.period, picture.width)
      const color = dominant(picture, { x0, y0, x1, y1 })
      if (color) data.set(color, (cy * width + cx) * 4)
    }
  }
  return { data, width, height }
}

/** The picture at one pixel per cell when it is blown-up pixel art, or null when it already is at its own size. */
export function unscale(picture: Picture): Picture | null {
  const grid = detectGrid(picture)
  return grid && downscale(picture, grid)
}
