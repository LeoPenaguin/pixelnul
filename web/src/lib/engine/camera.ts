// Board camera: pure maths (no DOM), testable on its own.

export type Point = { x: number; y: number }
/** x, y = world coordinate at the screen centre; zoom = on-screen pixel size, in CSS px. */
export type Cam = Point & { zoom: number }
export type Viewport = { w: number; h: number }
/** Area of the world: top-left x, y, size w × h (fractional while a template is resized). */
export type Box = { x: number; y: number; w: number; h: number }
/** Rectangle of pixels, corners included: x0 ≤ x1, y0 ≤ y1. */
export type Rect = { x0: number; y0: number; x1: number; y1: number }

export const MIN_ZOOM = 1 // max zoom out: the whole 640 × 360 world fits in 640 × 360 screen px
export const MAX_ZOOM = 24 // max zoom in: enough to aim, more adds nothing
export const HOME: Cam = { x: 0, y: 0, zoom: 6 }
const MAX_FLIGHT_SCREENS = 3 // beyond that, "teleport" near the target then animate the rest
const FOLLOW_MARGIN = 80 // px: the keyboard cursor stays at least this far from the edge
export const DRAG_THRESHOLD = 4 // CSS px: a pointer moving less than this clicks

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value))

export const clampZoom = (zoom: number) => clamp(zoom, MIN_ZOOM, MAX_ZOOM)

// `half` is half the world size: the world, centred on 0, 0, spans [-half.x, half.x) × [-half.y, half.y).

/** First and last chunk indexes along an axis of half-length `half`, for chunks of `size`. */
export const chunkRange = (half: number, size: number): [number, number] => [
  Math.floor(-half / size),
  Math.ceil(half / size) - 1,
]

/** Is pixel p inside the world? */
export const inWorld = (point: Point, half: Point) =>
  point.x >= -half.x && point.x < half.x && point.y >= -half.y && point.y < half.y

/** The rectangle with corners a and b, in any order. */
export const rectFrom = (first: Point, second: Point): Rect => ({
  x0: Math.min(first.x, second.x),
  y0: Math.min(first.y, second.y),
  x1: Math.max(first.x, second.x),
  y1: Math.max(first.y, second.y),
})

/** Number of pixels in r. */
export const area = (rect: Rect) => (rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1)

/** Nearest world pixel to p. */
export const clampPixel = (point: Point, half: Point): Point => ({
  x: clamp(point.x, -half.x, half.x - 1),
  y: clamp(point.y, -half.y, half.y - 1),
})

/** Keeps the view centre inside the world. */
export function clampCam(cam: Cam, half: Point): Cam {
  return { x: clamp(cam.x, -half.x, half.x), y: clamp(cam.y, -half.y, half.y), zoom: cam.zoom }
}

/** Screen coordinates (CSS px) → world coordinates. */
export function toWorld(cam: Cam, viewport: Viewport, sx: number, sy: number): Point {
  return { x: cam.x + (sx - viewport.w / 2) / cam.zoom, y: cam.y + (sy - viewport.h / 2) / cam.zoom }
}

/** The canvas transform that draws in world coordinates: the camera at the screen centre, scaled by the zoom and
 *  the screen's pixel ratio. */
export function worldTransform(cam: Cam, { w, h }: Viewport, pixelRatio: number) {
  const scale = cam.zoom * pixelRatio
  return [scale, 0, 0, scale, (w / 2 - cam.x * cam.zoom) * pixelRatio, (h / 2 - cam.y * cam.zoom) * pixelRatio] as const
}

/** Zooms while keeping a screen point (CSS px) under the pointer. */
export function zoomAround(cam: Cam, factor: number, viewport: Viewport, { x: sx, y: sy }: Point): Cam {
  const next = { ...cam, zoom: clampZoom(cam.zoom * factor) }
  const before = toWorld(cam, viewport, sx, sy)
  const after = toWorld(next, viewport, sx, sy)
  return { x: cam.x + before.x - after.x, y: cam.y + before.y - after.y, zoom: next.zoom }
}

/** Shifts the view just enough for pixel p to stay on screen, away from the edge. */
export function keepVisible(cam: Cam, viewport: Viewport, pixel: Point): Cam {
  const follow = (center: number, size: number, position: number) => {
    const margin = Math.min(FOLLOW_MARGIN, size / 4) / cam.zoom
    const lo = center - size / 2 / cam.zoom + margin // first world pixel to keep visible
    const hi = center + size / 2 / cam.zoom - margin
    if (position < lo) return center + position - lo
    return position + 1 > hi ? center + position + 1 - hi : center
  }
  return { x: follow(cam.x, viewport.w, pixel.x), y: follow(cam.y, viewport.h, pixel.y), zoom: cam.zoom }
}

/** Start point of an animation: when too far, start a few screens before the target
 *  (otherwise every chunk along the way would load). */
export function flightStart(from: Cam, to: Cam, viewport: Viewport): Cam {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const reach = (MAX_FLIGHT_SCREENS * Math.max(viewport.w, viewport.h)) / from.zoom
  const dist = Math.hypot(dx, dy)
  if (dist <= reach) return from
  const ratio = reach / dist
  return { ...from, x: to.x - dx * ratio, y: to.y - dy * ratio }
}

/** Distance and midpoint of two fingers (screen coordinates). */
export function pinchOf([first, second]: [Point, Point]) {
  return {
    dist: Math.hypot(second.x - first.x, second.y - first.y),
    mx: (first.x + second.x) / 2,
    my: (first.y + second.y) / 2,
  }
}

/** Ease in, then out. */
export const ease = (progress: number) =>
  progress < 0.5 ? 4 * progress * progress * progress : 1 - (-2 * progress + 2) ** 3 / 2

/** Position at progress e ∈ [0, 1]; zoom on a log scale for a steady feel. */
export function interpolate(from: Cam, to: Cam, progress: number): Cam {
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
    zoom: from.zoom * (to.zoom / from.zoom) ** progress,
  }
}
