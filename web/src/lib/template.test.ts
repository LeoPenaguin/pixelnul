import { afterEach, describe, expect, test, vi } from 'vitest'
import { dots, loadTemplate, pixelate, saveTemplate, templateColor } from './template'

const PALETTE = ['#FFFFFF', '#000000', '#E52521']
const px = (p: { data: Uint8ClampedArray }, i: number) => [...p.data.slice(i * 4, i * 4 + 4)]

/** A width × height picture filled with one RGBA colour. */
const plain = (width: number, height: number, rgba: number[]) => ({
  data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => rgba[i % 4]),
  width,
  height,
})

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('pixelate', () => {
  test('shrinks to the width, keeps the proportions, takes the nearest palette colour', () => {
    const p = pixelate(plain(40, 20, [200, 50, 40, 255]), 4, PALETTE)
    expect([p.width, p.height]).toEqual([4, 2])
    expect(px(p, 0)).toEqual([229, 37, 33, 255])
  })

  test('keeps mostly transparent pixels transparent', () => {
    expect(px(pixelate(plain(2, 2, [0, 0, 0, 40]), 2, PALETTE), 0)[3]).toBe(0)
  })

  test('grows without blurring, at least one pixel high', () => {
    const src = { data: Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255]), width: 2, height: 1 }
    const p = pixelate(src, 4, PALETTE)
    expect([p.width, p.height]).toEqual([4, 2])
    expect([px(p, 1), px(p, 2)]).toEqual([
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ])
    expect(pixelate(plain(100, 1, [0, 0, 0, 255]), 2, PALETTE).height).toBe(1)
  })
})

test('dots keep each pixel in the top-left cell of its square only', () => {
  const d = dots(plain(2, 1, [0, 0, 0, 255]), 3)
  expect([d.width, d.height]).toEqual([6, 3])
  expect(px(d, 0)).toEqual([0, 0, 0, 255]) // first pixel
  expect(px(d, 3)).toEqual([0, 0, 0, 255]) // second
  expect(px(d, 1)).toEqual([0, 0, 0, 0])
  expect(px(d, d.width)).toEqual([0, 0, 0, 0])
})

test('templateColor: the colour wanted on a board pixel, none outside, on a transparent pixel or hidden', () => {
  const picture = { data: Uint8ClampedArray.from([229, 37, 33, 255, 0, 0, 0, 0]), width: 1, height: 2 }
  const t = { picture, x: 10, y: 20, placing: false, hidden: false }
  expect(templateColor(t, { x: 10, y: 20 })).toBe('#E52521')
  expect(templateColor(t, { x: 10, y: 21 })).toBeNull() // transparent
  for (const p of [
    { x: 9, y: 20 },
    { x: 11, y: 20 },
    { x: 10, y: 19 },
    { x: 10, y: 22 },
  ])
    expect(templateColor(t, p)).toBeNull()
  expect(templateColor({ ...t, hidden: true }, { x: 10, y: 20 })).toBeNull()
})

describe('storage', () => {
  const template = { picture: plain(2, 1, [229, 37, 33, 255]), x: -3, y: 4, placing: false, hidden: true }

  test('remembers the template, then forgets it', async () => {
    expect(await loadTemplate(PALETTE)).toBeNull()
    saveTemplate(template)
    const t = await loadTemplate(PALETTE)
    expect({ ...t, picture: undefined }).toEqual({ ...template, picture: undefined })
    expect([...(t?.picture.data ?? [])]).toEqual([...template.picture.data])
    saveTemplate(null)
    expect(await loadTemplate(PALETTE)).toBeNull()
  })

  test('snaps colours shifted on the way back to the palette', async () => {
    saveTemplate({ ...template, picture: plain(1, 1, [228, 38, 33, 255]) })
    expect(px((await loadTemplate(PALETTE))?.picture ?? plain(1, 1, []), 0)).toEqual([229, 37, 33, 255])
  })

  test('unreadable or blocked storage: nothing, and no error', async () => {
    localStorage.setItem('pixels:template', '{')
    expect(await loadTemplate(PALETTE)).toBeNull()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => {
      saveTemplate(template)
    }).not.toThrow()
  })
})
