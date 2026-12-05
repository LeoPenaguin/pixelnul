import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  dots,
  loadTemplate,
  onBoard,
  pixelate,
  saveTemplate,
  shareName,
  stepWidth,
  sharedPlace,
  shareTemplate,
  templateColor,
} from './template'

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
  vi.unstubAllGlobals()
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

test('stepWidth goes through round scales of the image, by a tenth below ¼ or past the last one', () => {
  expect([stepWidth(12, 12, 1), stepWidth(12, 12, -1)]).toEqual([24, 6]) // ×2, ½
  expect([stepWidth(13, 12, 1), stepWidth(13, 12, -1)]).toEqual([24, 12]) // in between: the next one, ×1
  expect([stepWidth(48, 12, 1), stepWidth(6, 12, -1)]).toEqual([60, 4]) // ×5; ⅓
  expect([stepWidth(100, 4000, 1), stepWidth(100, 4000, -1)]).toEqual([110, 91]) // a photo: a tenth
  expect(stepWidth(3, 12, -1)).toBe(2) // ¼ already: a tenth, at least a pixel
})

test('onBoard keeps a template on the board, one bigger than it pinned to its top-left edge', () => {
  expect(onBoard(-5, 3, 4, 2, 320, 180)).toEqual({ x: -5, y: 3 }) // already on it
  expect(onBoard(-400, 200, 4, 2, 320, 180)).toEqual({ x: -320, y: 178 })
  expect(onBoard(400, -200, 4, 2.4, 320, 180)).toEqual({ x: 316, y: -180 })
  expect(onBoard(10, 10, 640, 400, 320, 180)).toEqual({ x: -320, y: -180 })
})

describe('sharing', () => {
  const template = { picture: plain(4, 2, [0, 0, 0, 255]), x: -30, y: 7, placing: false, hidden: false }
  const TEXT = 'Modèle pixelnul : x -30, y 7, largeur 4 · https://pixelnul.com'

  test('the file name carries the position and width, read back even once renamed', () => {
    expect(shareName(template)).toBe('pixelnul-modele-x-30-y7-l4.png')
    expect(sharedPlace('pixelnul-modele-x-30-y7-l4 (1).png')).toEqual({ x: -30, y: 7, width: 4 })
    expect(sharedPlace('logo.png')).toBeNull()
  })

  test('opens the share sheet with the image blown up, square pixels, and where to lay it', async () => {
    const share = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { canShare: () => true, share })
    expect(await shareTemplate(template, 'https://pixelnul.com')).toBeNull()
    const [{ files, text }] = share.mock.calls[0] as unknown as [{ files: File[]; text: string }]
    expect(text).toBe(TEXT)
    expect(files[0].name).toBe('pixelnul-modele-x-30-y7-l4.png')
    const bitmap = await createImageBitmap(files[0])
    expect([bitmap.width, bitmap.height]).toEqual([1000, 500])
  })

  test('nothing more when the share sheet is closed', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const share = () => Promise.reject(new DOMException('closed', 'AbortError'))
    vi.stubGlobal('navigator', { canShare: () => true, share })
    expect(await shareTemplate(template, 'https://pixelnul.com')).toBeNull()
    expect(click).not.toHaveBeenCalled()
  })

  test('without file sharing (or refused): downloads the image and copies the text', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await shareTemplate(template, 'https://pixelnul.com')).toBe('Image du modèle téléchargée, position copiée')
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('pixelnul-modele-x-30-y7-l4.png')
    expect(writeText).toHaveBeenCalledWith(TEXT)

    const share = () => Promise.reject(new DOMException('no gesture', 'NotAllowedError'))
    const clipboard = { writeText: () => Promise.reject(new Error('blocked')) }
    vi.stubGlobal('navigator', { canShare: () => true, share, clipboard })
    expect(await shareTemplate(template, 'https://pixelnul.com')).toBe('Image du modèle téléchargée')
    expect(click).toHaveBeenCalledTimes(2)
  })
})
