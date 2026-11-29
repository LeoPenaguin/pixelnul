import { describe, expect, it } from 'vitest'
import { stubFetch } from '../test/fakes'
import { fillZones, layPicture, readImage, toBlocks } from './stamp'

const PALETTE = ['#FFFFFF', '#000000', '#E52521']

/** A width × height picture from rows of characters: '.' transparent, 'w' white, 'k' black, 'r' reddish. */
function picture(rows: string[]) {
  const rgba: Record<string, number[]> = {
    '.': [0, 0, 0, 0],
    w: [250, 250, 250, 255],
    k: [10, 10, 10, 255],
    r: [200, 50, 40, 255],
  }
  return {
    data: Uint8ClampedArray.from(
      rows
        .join('')
        .split('')
        .flatMap((ch) => rgba[ch]),
    ),
    width: rows[0].length,
    height: rows.length,
  }
}

describe('toBlocks', () => {
  it('maps each pixel to the nearest palette colour and merges runs along a row', () => {
    expect(toBlocks(picture(['kkrw']), PALETTE)).toEqual([
      { x0: 0, y0: 0, x1: 1, y1: 0, c: 1 },
      { x0: 2, y0: 0, x1: 2, y1: 0, c: 2 },
      { x0: 3, y0: 0, x1: 3, y1: 0, c: 0 },
    ])
  })

  it('stacks identical runs of consecutive rows into one rectangle', () => {
    expect(toBlocks(picture(['kk.', 'kk.', 'kkk']), PALETTE)).toEqual([
      { x0: 0, y0: 0, x1: 1, y1: 1, c: 1 },
      { x0: 0, y0: 2, x1: 2, y1: 2, c: 1 },
    ])
  })

  it('leaves transparent pixels out', () => {
    expect(toBlocks(picture(['k.k', '...']), PALETTE)).toEqual([
      { x0: 0, y0: 0, x1: 0, y1: 0, c: 1 },
      { x0: 2, y0: 0, x1: 2, y1: 0, c: 1 },
    ])
  })
})

describe('readImage', () => {
  it('decodes an image file into its pixels', async () => {
    const canvas = new OffscreenCanvas(2, 1)
    const ctx = canvas.getContext('2d')
    ctx!.fillStyle = '#E52521'
    ctx!.fillRect(1, 0, 1, 1)
    const img = await readImage(await canvas.convertToBlob())
    expect([img.width, img.height]).toEqual([2, 1])
    expect([...img.data]).toEqual([0, 0, 0, 0, 229, 37, 33, 255])
  })

  it('rejects a file that is not an image', async () => {
    await expect(readImage(new Blob(['nope']))).rejects.toThrow()
  })
})

/** Fake fill endpoint: records each rectangle, refuses with 413 from the `refuseAt`-th call (1-based). */
function fills(refuseAt = Infinity) {
  const calls: unknown[] = []
  stubFetch({
    '/api/admin/fill': (_, init) => {
      calls.push(JSON.parse(init?.body as string))
      return new Response('', { status: calls.length >= refuseAt ? 413 : 200 })
    },
  })
  return calls
}

describe('layPicture', () => {
  const half = { w: 4, h: 4 }

  it('lays each block centred on the point', async () => {
    const calls = fills()
    expect(await layPicture(picture(['kkr']), 0, 0, half, PALETTE)).toBeNull()
    expect(calls).toEqual([
      { x0: -1, y0: 0, x1: 0, y1: 0, c: 1 },
      { x0: 1, y0: 0, x1: 1, y1: 0, c: 2 },
    ])
  })

  it('refuses a picture that overflows the board, and stops at the first refusal', async () => {
    const calls = fills(1)
    expect(await layPicture(picture(['kk']), 4, 0, half, PALETTE)).toBe('Ça dépasse de la toile')
    expect(calls).toEqual([])
    expect(await layPicture(picture(['kr']), 0, 0, half, PALETTE)).toBe('Trop grand : 65 536 pixels au plus')
    expect(calls).toHaveLength(1)
  })
})

describe('fillZones', () => {
  it('reports the zones left after each fill, and stops at the first refusal', async () => {
    const calls = fills(2)
    const zones = [
      { x0: 0, y0: 0, x1: 1, y1: 1 },
      { x0: 3, y0: 3, x1: 3, y1: 3 },
      { x0: 5, y0: 5, x1: 5, y1: 5 },
    ]
    const left: unknown[] = []
    expect(await fillZones(zones, 2, (l) => left.push(l))).toBe('Trop grand : 65 536 pixels au plus')
    expect(left).toEqual([zones.slice(1)])
    expect(calls).toHaveLength(2)
    fills()
    expect(await fillZones(zones.slice(2), 2, () => undefined)).toBeNull()
  })
})
