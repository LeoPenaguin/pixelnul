import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { config, frames, stubFetch } from '../../test/fakes'
import { HOME } from './camera'
import { World } from './world'

// Half the world size: the world spans [-HX, HX) × [-HY, HY).
const HX = config.worldWidth / 2
const HY = config.worldHeight / 2

let canvas: HTMLCanvasElement
let minimap: HTMLCanvasElement

// A 400 × 300 canvas at the top left: screen coordinates = canvas coordinates.
function setup() {
  canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px'
  minimap = document.createElement('canvas')
  minimap.style.cssText = 'position:fixed;left:500px;top:0;width:100px;height:100px'
  document.body.append(canvas, minimap)
  // Test events are not real pointers: capture would fail.
  canvas.setPointerCapture = vi.fn()
  minimap.setPointerCapture = vi.fn()
  return new World(canvas, config)
}

const pointer = (element: HTMLElement, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  element.dispatchEvent(
    new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true, ...init }),
  )

const wheel = (init: WheelEventInit) => canvas.dispatchEvent(new WheelEvent('wheel', { cancelable: true, ...init }))

const rgbAt = (c: HTMLCanvasElement, x: number, y: number) => {
  const pixelRatio = devicePixelRatio
  return Array.from(
    c
      .getContext('2d')!
      .getImageData(x * pixelRatio, y * pixelRatio, 1, 1)
      .data.slice(0, 3),
  )
}

/** Waits for an animation to end (450 ms). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 600))

beforeEach(() => {
  // Chunk 0:0: pixel (0, 0) black, (1, 0) red; other chunks are empty.
  stubFetch({
    '/api/boards/main/chunks/0/0': () => new Response(new Uint8Array([1, 2])),
    '/api/boards/main/chunks/': () => new Response(new Uint8Array()),
  })
})

afterEach(() => {
  canvas.remove()
  minimap.remove()
  vi.unstubAllGlobals()
})

describe('rendering', () => {
  test('draws the chunks, the grid, the hover and the minimap', async () => {
    const world = setup()
    world.setMinimap(minimap)
    const view = vi.fn()
    world.onView = view
    world.setCam({ x: 1, y: 1, zoom: 20 })
    await vi.waitFor(async () => {
      await frames()
      expect(rgbAt(canvas, 190, 140)).toEqual([0, 0, 0]) // pixel (0, 0)
    })
    expect(rgbAt(canvas, 210, 140)).toEqual([0xe5, 0x25, 0x21]) // pixel (1, 0)
    expect(view).toHaveBeenLastCalledWith({ x: 1, y: 1 })
    expect(minimap.width).toBe(100 * devicePixelRatio)

    world.hover = { x: 2, y: 2 }
    world.redraw()
    await frames()
    expect(rgbAt(canvas, 220, 175)).toEqual([0, 0, 0]) // hovered pixel outline (left edge)

    world.setGrid(false)
    expect(world.showGrid).toBe(false)
    world.setCam({ x: 1, y: 1, zoom: 2 }) // zoomed out: the minimap changes step smoothly
    await frames(10)
  })

  test('a template shows as dots in the middle of its pixels, the board around them, until removed', async () => {
    const world = setup()
    world.setCam({ x: 1, y: 1, zoom: 20 }) // pixel (5, 5) spans screen 280-300 × 230-250
    const picture = { data: Uint8ClampedArray.from([229, 37, 33, 255]), width: 1, height: 1 }
    world.setTemplate({ picture, x: 5, y: 5, placing: false })
    await frames()
    expect(rgbAt(canvas, 290, 240)).toEqual([229, 37, 33]) // the dot, opaque
    expect(rgbAt(canvas, 282, 232)).toEqual([255, 255, 255]) // the board around it
    world.setCam({ x: 1, y: 1, zoom: 4 }) // zoomed out: pixel (5, 5) spans screen 216-220 × 166-170
    await frames()
    expect(rgbAt(canvas, 218, 168)).toEqual([229, 37, 33]) // a dot half a pixel wide: 217-219
    expect(rgbAt(canvas, 216, 166)).toEqual([255, 255, 255])
    world.setCam({ x: 1, y: 1, zoom: 20 })
    world.setTemplate(null)
    await frames()
    expect(rgbAt(canvas, 290, 240)).toEqual([255, 255, 255])
  })

  test('a template being placed is framed, moved by dragging it, resized by a corner, keeping its proportions', async () => {
    const world = setup()
    world.setCam({ x: 1, y: 1, zoom: 20 }) // the 2 × 2 template on (5, 5) spans screen 280-320 × 230-270
    const red = [229, 37, 33, 255]
    world.setTemplate({
      picture: { data: Uint8ClampedArray.from([...red, ...red, ...red, ...red]), width: 2, height: 2 },
      x: 5,
      y: 5,
      placing: true,
    })
    const changes: number[][] = []
    world.onTemplateChange = (x, y, width) => changes.push([x, y, width])
    const placed: number[][] = []
    world.onPlace = (x, y) => placed.push([x, y])
    await frames()
    expect(rgbAt(canvas, 280, 230)).toEqual([255, 255, 255]) // the top-left handle
    expect(rgbAt(canvas, 290, 240)).toEqual([229, 37, 33]) // a dot
    expect(rgbAt(canvas, 286, 248)).toEqual([242, 145, 143]) // around it, the picture at half opacity over white
    const cursorAt = (x: number, y: number) => {
      pointer(canvas, 'pointermove', x, y)
      return canvas.style.cursor
    }
    expect([cursorAt(300, 250), cursorAt(280, 230), cursorAt(320, 230)]).toEqual(['move', 'nwse-resize', 'nesw-resize'])

    const drag = async (from: [number, number], to: [number, number]) => {
      pointer(canvas, 'pointerdown', ...from)
      pointer(canvas, 'pointermove', ...to)
      await frames()
      pointer(canvas, 'pointerup', ...to)
    }
    const dragged: unknown[] = []
    world.onTemplateDrag = (box) => dragged.push(box)
    await drag([300, 250], [340, 270]) // 2 pixels right, 1 down
    expect(changes.at(-1)).toEqual([7, 6, 2])
    expect(dragged).toEqual([{ x: 7, y: 6, w: 2, h: 2 }, null]) // followed while dragged, then over
    await drag([320, 270], [360, 310]) // bottom-right corner, twice as far from the top-left one
    expect(changes.at(-1)).toEqual([5, 5, 4])
    await drag([280, 230], [260, 210]) // top-left corner: the bottom-right one stays
    expect(changes.at(-1)).toEqual([4, 4, 3])

    pointer(canvas, 'pointerdown', 300, 250)
    pointer(canvas, 'pointerup', 300, 250) // a click on it: nothing
    pointer(canvas, 'pointerdown', 300, 250, { button: 2 })
    pointer(canvas, 'pointerup', 300, 250, { button: 2 }) // another button: no grip
    pointer(canvas, 'pointerdown', 100, 100)
    pointer(canvas, 'pointerup', 100, 100) // off it: a click, as usual
    expect(changes).toHaveLength(3)
    expect(placed).toEqual([[-4, -2]])

    await drag([290, 240], [290 + 20 * 1000, 240 + 20 * 1000]) // far past the corner of the board: stopped there
    expect(changes.at(-1)).toEqual([HX - 2, HY - 2, 2]) // the engine still has the 2 × 2 one on (5, 5)
  })

  test('a template being placed shows its size on its bottom edge, on the top one near the bottom of the screen', async () => {
    const world = setup()
    world.setCam({ x: 1, y: 1, zoom: 20 }) // pixel (5, 5) spans screen 280-300 × 230-250
    const picture = { data: Uint8ClampedArray.from([229, 37, 33, 255]), width: 1, height: 1 }
    world.setTemplate({ picture, x: 5, y: 5, placing: true })
    await frames()
    expect(rgbAt(canvas, 290, 261)).toEqual([0, 0, 0]) // the pill's bottom edge, 11 px under the frame's
    world.setCam({ x: 1, y: -1, zoom: 20 }) // now 270-290: no room for the pill's lower half in the 300 px canvas
    await frames()
    expect(rgbAt(canvas, 290, 281)).toEqual([0, 0, 0]) // the pill's bottom edge, 11 px under the frame's top edge
  })

  test('a template drag is dropped by a second finger or a cancelled pointer; laid, it has no grip', () => {
    const world = setup()
    world.setCam({ x: 1, y: 1, zoom: 20 })
    const picture = { data: Uint8ClampedArray.from([229, 37, 33, 255]), width: 1, height: 1 }
    world.setTemplate({ picture, x: 5, y: 5, placing: true })
    pointer(canvas, 'pointerdown', 290, 240)
    pointer(canvas, 'pointermove', 330, 240)
    pointer(canvas, 'pointerup', 330, 240) // nobody listening yet: harmless
    const changes: unknown[] = []
    world.onTemplateChange = (...args) => changes.push(args)
    pointer(canvas, 'pointerdown', 290, 240)
    pointer(canvas, 'pointerdown', 100, 100, { pointerId: 2 })
    pointer(canvas, 'pointerup', 100, 100, { pointerId: 2 })
    pointer(canvas, 'pointerup', 330, 280)
    pointer(canvas, 'pointerdown', 290, 240)
    canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }))
    pointer(canvas, 'pointerup', 330, 280)
    expect(changes).toEqual([])
    world.setTemplate({ picture, x: 5, y: 5, placing: false })
    expect(canvas.style.cursor).not.toBe('move')
    const placed: unknown[] = []
    world.onPlace = (...args) => placed.push(args)
    pointer(canvas, 'pointerdown', 290, 240)
    pointer(canvas, 'pointerup', 290, 240)
    expect(placed).toEqual([[5, 5]]) // laid: a click paints
  })

  test('zoomed out, the grid keeps a line every 10 and every 100 pixels, darker', async () => {
    const world = setup()
    world.setCam({ x: 50, y: 0, zoom: 2 }) // (50, 0) at the centre (200, 150); a pixel line every 2 px: too dense
    const red = (x: number) => rgbAt(canvas, x, 105)[0] // y = -22.5: on no horizontal line
    await vi.waitFor(async () => {
      await frames()
      expect(red(120)).toBeLessThan(red(110)) // x = 10
    })
    expect(red(300)).toBeLessThan(red(120)) // x = 100: darker
    expect(red(110)).toBe(red(112)) // x = 5, 6: no pixel lines

    world.setCam({ x: 50, y: 0, zoom: 1 }) // tens 10 px apart: too dense, only the hundreds stay
    await frames()
    expect(red(160)).toBe(red(155)) // x = 10, 5
    expect(red(250)).toBeLessThan(red(155)) // x = 100

    world.setCam({ x: 95, y: 0, zoom: 12 }) // pixel lines too: the hundreds go, two levels at most
    await frames()
    expect(rgbAt(canvas, 260, 106)[0]).toBe(rgbAt(canvas, 140, 106)[0]) // x = 100 like x = 90
  })

  test('live pixels and reload', async () => {
    const world = setup()
    world.setGrid(false) // no grid: exact colours
    world.setCam({ x: 0, y: 0, zoom: 20 })
    await vi.waitFor(async () => {
      await frames()
      expect(rgbAt(canvas, 210, 150)).toEqual([0, 0, 0])
    })
    world.setPixel(0, 0, 3)
    await frames()
    expect(rgbAt(canvas, 210, 150)).toEqual([0x1f, 0x5b, 0xff])
    const calls = vi.mocked(fetch).mock.calls.length
    world.reload()
    await frames()
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(calls)
    world.reload({ x: 0, y: 0 }) // a refused pixel: its chunk again
    await vi.waitFor(async () => {
      await frames()
      expect(rgbAt(canvas, 210, 150)).toEqual([0, 0, 0])
    })
  })

  test('chunks sticking out of the world are clipped at its edge', async () => {
    stubFetch({
      '/api/boards/main/chunks/-2/0': () => new Response(new Uint8Array(256 * 256).fill(1)), // all black, x from -512
      '/api/boards/main/chunks/': () => new Response(new Uint8Array()),
    })
    const world = setup()
    world.setGrid(false)
    world.setCam({ x: -HX, y: 10, zoom: 12 }) // the world's left edge is at screen x = 200
    await vi.waitFor(async () => {
      await frames()
      expect(rgbAt(canvas, 210, 150)).toEqual([0, 0, 0]) // inside
    })
    expect(rgbAt(canvas, 190, 150)).toEqual([0xe5, 0xe5, 0xe5]) // outside: background, not the chunk
  })

  test('default callbacks do nothing', async () => {
    const world = setup()
    await frames()
    pointer(canvas, 'pointermove', 10, 10)
    pointer(canvas, 'pointerdown', 10, 10)
    pointer(canvas, 'pointerup', 10, 10)
    expect(world.hover).not.toBeNull()
    world.setSelecting(true)
    expect(world.rects).toEqual([])
  })
})

describe('camera', () => {
  test('toWorld and clamped setCam', () => {
    const world = setup()
    expect(world.toWorld(200, 150)).toEqual({ x: 0, y: 0 })
    world.setCam({ x: 1e9, y: 0, zoom: 1000 })
    expect(world.cam).toEqual({ x: HX, y: 0, zoom: 24 })
  })

  test('animated recenter and zoomBy, rapid presses add up', async () => {
    const world = setup()
    world.setCam({ x: 50, y: 50, zoom: 4 })
    world.recenter()
    await settle()
    expect(world.cam).toEqual(HOME)
    world.zoomBy(1.5)
    world.zoomBy(1.5) // during the animation: starts from the previous target
    await settle()
    expect(world.cam.zoom).toBeCloseTo(13.5)
  })

  test('jumpTo goes to the pixel, highlights it for a few seconds, and a far jump starts nearby', async () => {
    const world = setup()
    world.zoomBy(1.5)
    world.jumpTo(1e9, -1e9) // clamped to the world; zoom taken from the running animation
    expect(world.cam.x).toBeGreaterThan(100) // teleported near the target
    await settle()
    expect(world.cam).toEqual({ x: HX - 0.5, y: -HY + 0.5, zoom: 9 })
    world.jumpTo(3, 4) // replaces the current highlight
    world.zoomBy(1) // keeps the end of the jump (highlight)
    await settle()
    expect(world.cam).toMatchObject({ x: 3.5, y: 4.5 })
    await new Promise((resolve) => setTimeout(resolve, 2600)) // the highlight fades
  })

  test('zoomAt keeps the point under the pointer', () => {
    const world = setup()
    world.zoomAt(2, 0, 0)
    expect(world.cam.zoom).toBe(12)
    expect(world.toWorld(0, 0).x).toBeCloseTo(-200 / 6)
  })

  test('setCursor targets a clamped pixel and makes the view follow', async () => {
    const world = setup()
    world.jumpTo(0, 0)
    await settle() // a highlight is running: the cursor clears it
    expect(world.setCursor(100, 0)).toEqual({ x: 100, y: 0 })
    expect(world.cam.x).toBeGreaterThan(80)
    expect(world.setCursor(1e9, 0)).toEqual({ x: HX - 1, y: 0 })
  })

  test('reduced motion: instant moves', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const world = setup()
    world.recenter()
    expect(world.cam).toEqual(HOME)
    world.jumpTo(10, 10)
    expect(world.cam).toEqual({ x: 10.5, y: 10.5, zoom: 6 })
  })
})

describe('mouse', () => {
  test('hover, click to paint, leaving the board', async () => {
    const world = setup()
    const hover = vi.fn()
    const place = vi.fn()
    world.onHover = hover
    world.onPlace = place
    await frames()
    pointer(canvas, 'pointermove', 200, 150)
    pointer(canvas, 'pointermove', 201, 151) // same pixel: no new call
    expect(hover).toHaveBeenCalledTimes(1)
    expect(hover).toHaveBeenCalledWith({ x: 0, y: 0 })

    pointer(canvas, 'pointerdown', 200, 150)
    pointer(canvas, 'pointerup', 200, 150)
    expect(place).toHaveBeenCalledWith(0, 0)

    pointer(canvas, 'pointerdown', 200, 150, { button: 2 })
    pointer(canvas, 'pointerup', 200, 150, { button: 2 }) // right click: paints nothing
    expect(place).toHaveBeenCalledTimes(1)

    canvas.dispatchEvent(new PointerEvent('pointerleave'))
    expect(hover).toHaveBeenLastCalledWith(null)
    expect(world.hover).toBeNull()
  })

  test('outside the world: no hover, no paint, no grid', async () => {
    const world = setup()
    const hover = vi.fn()
    const place = vi.fn()
    world.onHover = hover
    world.onPlace = place
    world.setCam({ x: HX, y: 0, zoom: 12 }) // the right half of the canvas is outside
    pointer(canvas, 'pointermove', 100, 150)
    expect(hover).toHaveBeenLastCalledWith({ x: HX - 9, y: 0 })
    pointer(canvas, 'pointermove', 296, 150)
    pointer(canvas, 'pointermove', 310, 150) // still outside: no new call
    expect(hover).toHaveBeenCalledTimes(2)
    expect(hover).toHaveBeenLastCalledWith(null)
    expect(canvas.style.cursor).toBe('grab') // only dragging works here

    pointer(canvas, 'pointerdown', 296, 150)
    pointer(canvas, 'pointerup', 296, 150)
    expect(place).not.toHaveBeenCalled()
    await frames()
    expect(rgbAt(canvas, 296, 150)).toEqual([0xe5, 0xe5, 0xe5]) // where a grid line would be
  })

  test('dragging pans the view without painting', () => {
    const world = setup()
    const place = vi.fn()
    world.onPlace = place
    pointer(canvas, 'pointerdown', 200, 150)
    pointer(canvas, 'pointermove', 202, 150) // below the threshold: not a drag yet
    expect(world.cam.x).toBe(0)
    pointer(canvas, 'pointermove', 224, 150) // drag: the view follows from the last move
    expect(world.cam.x).toBe(-22 / 6)
    expect(canvas.style.cursor).toBe('grabbing')
    pointer(canvas, 'pointermove', 236, 150, { pointerId: 2 }) // other pointer: hover only
    expect(world.cam.x).toBe(-22 / 6)
    canvas.dispatchEvent(new PointerEvent('pointerleave')) // leaving while dragging: kept
    expect(world.hover).not.toBeNull()
    pointer(canvas, 'pointerup', 224, 150)
    expect(place).not.toHaveBeenCalled()
    expect(canvas.style.cursor).toBe('')
  })

  test('the cursor shows when a click cannot paint', () => {
    const world = setup()
    pointer(canvas, 'pointermove', 200, 150)
    expect(canvas.style.cursor).toBe('')
    world.setCanPaint(false)
    expect(canvas.style.cursor).toBe('not-allowed')
    world.setCanPaint(true)
    expect(canvas.style.cursor).toBe('')
  })

  test('wheel pans, Ctrl or Cmd + wheel zooms, clamped per notch', () => {
    const world = setup()
    wheel({ deltaX: 120, deltaY: 24 })
    expect(world.cam).toMatchObject({ x: 20, y: 4 })
    wheel({ deltaY: 3, deltaMode: 1 }) // in lines
    expect(world.cam.y).toBe(12)
    wheel({ deltaY: 1, deltaMode: 2 }) // in pages
    expect(world.cam.y).toBe(62)
    wheel({ deltaY: -1000, ctrlKey: true, clientX: 200, clientY: 150 })
    expect(world.cam.zoom).toBeCloseTo(6 * Math.exp(0.4))
    wheel({ deltaY: 10, metaKey: true })
    expect(world.cam.zoom).toBeCloseTo(6 * Math.exp(0.3))
  })
})

describe('touch', () => {
  test('a two-finger pinch zooms around the fingers and follows them, without painting', () => {
    const world = setup()
    const place = vi.fn()
    world.onPlace = place
    pointer(canvas, 'pointerdown', 150, 150)
    pointer(canvas, 'pointermove', 160, 150) // the first finger starts a drag…
    pointer(canvas, 'pointerdown', 250, 150, { pointerId: 2 }) // …that the second one turns into a pinch
    const { x, zoom } = world.cam
    pointer(canvas, 'pointermove', 300, 150, { pointerId: 2 }) // 90 → 140 px apart, midpoint 205 → 230
    expect(world.cam.zoom).toBeCloseTo((zoom * 140) / 90)
    expect(world.toWorld(230, 150).x).toBeCloseTo(x + (205 - 200) / zoom) // the point under the fingers stays there
    pointer(canvas, 'pointerdown', 400, 400, { pointerId: 3 }) // a third finger: ignored
    pointer(canvas, 'pointermove', 420, 400, { pointerId: 3 })
    pointer(canvas, 'pointerup', 420, 400, { pointerId: 3 })
    expect(world.cam.zoom).toBeCloseTo((zoom * 140) / 90)
    pointer(canvas, 'pointerup', 300, 150, { pointerId: 2 })
    pointer(canvas, 'pointermove', 100, 150) // the finger left neither pans…
    expect(world.cam.zoom).toBeCloseTo((zoom * 140) / 90)
    pointer(canvas, 'pointerup', 100, 150) // …nor paints
    expect(place).not.toHaveBeenCalled()
    pointer(canvas, 'pointerdown', 200, 150) // a new tap paints again
    pointer(canvas, 'pointerup', 200, 150)
    expect(place).toHaveBeenCalledOnce()
  })

  test('a cancelled pointer paints nothing and ends the pinch', () => {
    const world = setup()
    const place = vi.fn()
    world.onPlace = place
    pointer(canvas, 'pointerdown', 200, 150)
    pointer(canvas, 'pointercancel', 200, 150)
    pointer(canvas, 'pointerup', 200, 150)
    expect(place).not.toHaveBeenCalled()
    pointer(canvas, 'pointerdown', 150, 150)
    pointer(canvas, 'pointerdown', 250, 150, { pointerId: 2 })
    pointer(canvas, 'pointercancel', 250, 150, { pointerId: 2 })
    pointer(canvas, 'pointercancel', 150, 150)
    pointer(canvas, 'pointerdown', 200, 150) // nothing left over: a tap paints
    pointer(canvas, 'pointerup', 200, 150)
    expect(place).toHaveBeenCalledOnce()
  })
})

describe('minimap', () => {
  test('dragging pans the view, a click animates there', async () => {
    const world = setup()
    world.setMinimap(minimap)
    await frames()
    pointer(minimap, 'pointermove', 550, 50) // not pressed: nothing
    pointer(minimap, 'pointerdown', 550, 50)
    pointer(minimap, 'pointermove', 551, 50) // below the threshold
    expect(world.cam.x).toBe(0)
    pointer(minimap, 'pointermove', 560, 50) // 10 px × 256 / 100
    expect(world.cam.x).toBeCloseTo(25.6)
    pointer(minimap, 'pointermove', 570, 50) // already dragging: follows every move
    expect(world.cam.x).toBeCloseTo(51.2)
    expect(minimap.style.cursor).toBe('grabbing')
    pointer(minimap, 'pointerup', 570, 50)
    expect(world.cam.x).toBeCloseTo(51.2)
    expect(minimap.style.cursor).toBe('')
    await frames() // the minimap follows the view

    pointer(minimap, 'pointerdown', 575, 50)
    pointer(minimap, 'pointerup', 575, 50) // click: goes to the aimed point
    await settle()
    expect(world.cam.x).toBeCloseTo(51.2 + 25 * 2.56, 0)
    pointer(minimap, 'pointerup', 575, 50) // released without a press: nothing
  })
})

describe('selection', () => {
  test('a drag or two clicks draw zones instead of painting; the other buttons still pan', async () => {
    const world = setup()
    const place = vi.fn()
    const select = vi.fn()
    world.onPlace = place
    world.onSelect = select
    world.setCam({ x: 0, y: 0, zoom: 20 }) // pixel x = floor((sx - 200) / 20), y = floor((sy - 150) / 20)
    world.setSelecting(true)
    pointer(canvas, 'pointermove', 400, 150) // over the board: the crosshair, even outside the world
    expect(canvas.style.cursor).toBe('crosshair')

    pointer(canvas, 'pointerdown', 210, 150)
    pointer(canvas, 'pointermove', 270, 190)
    await frames()
    expect(rgbAt(canvas, 250, 180)[0]).toBeLessThan(200) // the zone being drawn darkens the white
    pointer(canvas, 'pointerup', 270, 190)
    expect(world.rects).toEqual([{ x0: 0, y0: 0, x1: 3, y1: 2 }])
    expect(world.cam.x).toBe(0) // the drag did not pan

    pointer(canvas, 'pointerdown', 150, 150)
    pointer(canvas, 'pointerup', 150, 150)
    expect(world.corner).toEqual({ x: -3, y: 0 })
    await frames()
    pointer(canvas, 'pointerdown', 130, 130) // the opposite corner, in any direction
    pointer(canvas, 'pointerup', 130, 130)
    expect(world.rects[1]).toEqual({ x0: -4, y0: -1, x1: -3, y1: 0 })
    expect(world.corner).toBeNull()
    expect(place).not.toHaveBeenCalled()

    pointer(canvas, 'pointerdown', 200, 150, { button: 2 })
    pointer(canvas, 'pointermove', 260, 150, { button: 2 })
    pointer(canvas, 'pointerup', 260, 150, { button: 2 })
    expect(world.cam.x).toBe(-3)
    expect(world.rects).toHaveLength(2)

    world.setCam({ x: HX, y: 0, zoom: 20 }) // the right half of the canvas is outside
    pointer(canvas, 'pointerdown', 390, 150)
    pointer(canvas, 'pointerup', 390, 150)
    expect(world.corner).toBeNull()
    expect(select).toHaveBeenCalledTimes(4) // entering, the drag, both corners

    world.setSelecting(false)
    expect(world.rects).toEqual([])
    pointer(canvas, 'pointermove', 390, 150)
    expect(canvas.style.cursor).toBe('grab')
  })
})
