import { describe, expect, test } from 'vitest'
import { context2d } from './engine/canvas'
import { readImage, type Picture } from './stamp'
import { cellStarts, component, detectGrid, downscale, edgeProfile, fundamental, unscale } from './unscale'

const COLORS = [
  [229, 37, 33, 255],
  [255, 255, 255, 255],
  [0, 0, 0, 255],
  [40, 120, 220, 255],
  [250, 200, 30, 255],
  [0, 0, 0, 0],
]

/** A size × size sprite of random colours from COLORS (some transparent), the same for a given seed. */
function sprite(size: number, seed = 1): Picture {
  let s = seed
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const data = new Uint8ClampedArray(size * size * 4)
  for (let i = 0; i < size * size; i++) data.set(COLORS[Math.floor(rand() * COLORS.length)], i * 4)
  return { data, width: size, height: size }
}

/** The picture drawn at width × height, smoothed or not (as an editor or a browser would blow it up). */
function blowUp(p: Picture, width: number, height: number, smooth: boolean): Picture {
  const from = new OffscreenCanvas(p.width, p.height)
  context2d(from).putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0)
  const ctx = context2d(new OffscreenCanvas(width, height))
  ctx.imageSmoothingEnabled = smooth
  ctx.drawImage(from, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

/** The picture saved as a JPEG and read back: blurred edges, noisy colours, no transparency (on white). */
async function jpeg(p: Picture) {
  const canvas = new OffscreenCanvas(p.width, p.height)
  const ctx = context2d(canvas)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, p.width, p.height)
  const from = new OffscreenCanvas(p.width, p.height)
  context2d(from).putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0)
  ctx.drawImage(from, 0, 0)
  return readImage(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 }))
}

/** Share of pixels of `got` within `tolerance` of `want` on every channel (transparent ones matching transparent). */
function likeness(got: Picture, want: Picture, tolerance = 0) {
  let same = 0
  for (let i = 0; i < want.width * want.height; i++) {
    const [a, b] = [got.data.subarray(i * 4, i * 4 + 4), want.data.subarray(i * 4, i * 4 + 4)]
    const clear = a[3] === 0 && b[3] === 0
    if (clear || [0, 1, 2, 3].every((ch) => Math.abs(a[ch] - b[ch]) <= tolerance)) same++
  }
  return same / (want.width * want.height)
}

/** The same sprite with its transparent pixels on white, as a JPEG flattens it. */
function onWhite(p: Picture): Picture {
  const data = new Uint8ClampedArray(p.data)
  for (let i = 0; i < data.length; i += 4) if (!data[i + 3]) data.set([255, 255, 255, 255], i)
  return { ...p, data }
}

describe('unscale', () => {
  test('brings a sprite blown up by a fractional factor back to its pixels', () => {
    const s = sprite(64)
    const got = unscale(blowUp(s, 2000, 2000, false))
    expect(got && [got.width, got.height]).toEqual([64, 64])
    expect(got && likeness(got, s)).toBe(1)
  })

  test('brings a blown-up sprite back from a JPEG of it', async () => {
    const s = sprite(40, 7)
    const got = unscale(await jpeg(blowUp(s, 600, 600, false)))
    expect(got && [got.width, got.height]).toEqual([40, 40])
    expect(got && likeness(got, onWhite(s), 24)).toBeGreaterThan(0.98)
  })

  test('finds the grid of a cropped sprite, cells cut at the edges included', () => {
    const big = blowUp(sprite(30, 5), 300, 300, false) // 10 px cells
    const crop = context2d(new OffscreenCanvas(1, 1)).createImageData(284, 284)
    for (let y = 0; y < 284; y++)
      crop.data.set(big.data.subarray(((y + 4) * 300 + 4) * 4, ((y + 4) * 300 + 288) * 4), y * 284 * 4)
    const grid = detectGrid(crop)
    expect(grid?.x.period).toBeCloseTo(10, 1)
    expect(grid?.x.offset).toBeCloseTo(6, 0)
    expect(unscale(crop)?.width).toBe(29) // a cut cell counts when its middle is in
  })

  test('keeps rectangular cells', () => {
    const got = unscale(blowUp(sprite(48, 11), 480, 960, false))
    expect(got && [got.width, got.height]).toEqual([48, 48])
    expect(detectGrid(blowUp(sprite(48, 11), 480, 960, false))?.y.period).toBeCloseTo(20, 1)
  })

  test('leaves pictures at their own size alone', () => {
    expect(unscale(sprite(200))).toBeNull()
  })

  test('leaves photos alone', () => {
    const w = 400
    const data = new Uint8ClampedArray(w * w * 4)
    let s = 9
    for (let i = 0; i < w * w; i++) {
      s = (s * 16807) % 2147483647
      const [x, y] = [i % w, Math.floor(i / w)]
      data.set([(x * 255) / w, (y * 255) / w, 128 + (s % 40), 255], i * 4)
    }
    expect(unscale({ data, width: w, height: w })).toBeNull()
  })

  test('leaves plain and tiny pictures alone', () => {
    const plain = { data: new Uint8ClampedArray(100 * 100 * 4).fill(200), width: 100, height: 100 }
    expect(unscale(plain)).toBeNull()
    expect(unscale(sprite(4))).toBeNull()
  })
})

describe('detectGrid', () => {
  test('uses the found axis for one that shows no grid', () => {
    const w = 160
    const data = new Uint8ClampedArray(w * w * 4)
    for (let i = 0; i < w * w; i++) data.set(Math.floor((i % w) / 8) % 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4)
    const grid = detectGrid({ data, width: w, height: w })
    expect(grid?.x.period).toBeCloseTo(8, 1)
    expect(grid?.y.period).toBeCloseTo(8, 1)
  })
})

describe('building blocks', () => {
  test('edgeProfile sums the colour changes where a cell would start', () => {
    const p = {
      data: Uint8ClampedArray.from([0, 0, 0, 255, 10, 0, 0, 255, 10, 0, 0, 255, 0, 5, 0, 255]),
      width: 2,
      height: 2,
    }
    expect([...edgeProfile(p, true)]).toEqual([0, 25])
    expect([...edgeProfile(p, false)]).toEqual([0, 25])
  })

  test('component gives the share of the change on the grid and its offset', () => {
    const profile = Float64Array.from({ length: 100 }, (_, i) => (i % 10 === 3 ? 1 : 0))
    const { coherence, offset } = component(profile, 0.1)
    expect(coherence).toBeCloseTo(1, 5)
    expect(offset).toBeCloseTo(3, 5)
    expect(component(new Float64Array(10), 0.1).coherence).toBe(0)
  })

  test('fundamental keeps the cell size, not its harmonics', () => {
    const profile = Float64Array.from({ length: 400 }, (_, i) => (i % 12 === 0 ? 1 : 0))
    expect(1 / (fundamental(profile)?.f ?? 0)).toBeCloseTo(12, 1)
    expect(fundamental(new Float64Array(400))).toBeNull()
  })

  test('cellStarts keeps the cells whose middle is in', () => {
    expect(cellStarts({ period: 10, offset: 4 }, 30)).toEqual([4, 14, 24, 34]) // the cut first cell's middle is at -1
    expect(cellStarts({ period: 10, offset: 6 }, 30)).toEqual([-4, 6, 16, 26]) // ... at 1, the last one's at 31
  })

  test('downscale reads each cell away from its edges, transparent when most of it is', () => {
    // 3 px cells: the middle pixel decides; a cell of only half transparency stays opaque.
    const w = 6
    const data = new Uint8ClampedArray(w * 3 * 4)
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < w; x++) data.set(x < 3 ? [255, 0, 0, x === 1 ? 255 : 0] : [0, 0, 255, 255], (y * w + x) * 4)
    const got = downscale({ data, width: w, height: 3 }, { x: { period: 3, offset: 0 }, y: { period: 3, offset: 0 } })
    expect([...got.data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
    const clear = downscale(
      { data: new Uint8ClampedArray(36), width: 3, height: 3 },
      { x: { period: 3, offset: 0 }, y: { period: 3, offset: 0 } },
    )
    expect([...clear.data]).toEqual([0, 0, 0, 0])
  })
})
