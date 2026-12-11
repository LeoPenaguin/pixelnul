// Minimap: an overview centred on the camera. Its scale (displayed world width) moves in steps, with a smooth
// transition; dragging in it pans the view, clicking animates there.
import { DRAG_THRESHOLD, type Point } from './camera'
import { context2d } from './canvas'
import { BACKGROUND, outline } from './draw'

export const MINIMAP_SPAN = [256, 4096] as const

/** Target step for a view `view` world pixels wide. Doubles as soon as the view exceeds half the
 *  minimap, only steps down below 1/6: no flip-flopping around a threshold. */
export function stepSpan(target: number, view: number): number {
  let step = target
  while (step < 2 * view && step < MINIMAP_SPAN[1]) step *= 2
  while (step > 6 * view && step / 2 >= MINIMAP_SPAN[0]) step /= 2
  return step
}

/** Moves `span` towards the step (log scale, ~0.5 s per step). Returns the step once close enough. */
export function smoothSpan(span: number, target: number): number {
  const next = span * (target / span) ** 0.12
  return Math.abs(Math.log(target / next)) < 0.005 ? target : next
}

export type MinimapHandlers = {
  onGrab: () => void // a press: stop any animation
  onPan: (dx: number, dy: number) => void // a drag, in world pixels
  onPick: (p: Point) => void // a click: the world point under it
}

export class Minimap {
  private area = { x0: 0, y0: 0, span: MINIMAP_SPAN[0] as number } // world area shown
  private target: number = MINIMAP_SPAN[0] // target step; `area.span` glides towards it
  private drawn = false // the first drawing takes the step at once: no glide as the page opens

  constructor(
    private canvas: HTMLCanvasElement,
    handlers: MinimapHandlers,
  ) {
    // Relative to the gesture (not absolute): the minimap moves with the view without running away.
    let last: { x: number; y: number; moved: boolean } | null = null
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId)
      handlers.onGrab()
      last = { x: event.clientX, y: event.clientY, moved: false }
    })
    canvas.addEventListener('pointermove', (event) => {
      if (!last) return
      const dx = event.clientX - last.x
      const dy = event.clientY - last.y
      if (!last.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      last = { x: event.clientX, y: event.clientY, moved: true }
      canvas.style.cursor = 'grabbing'
      const scale = this.area.span / canvas.clientWidth
      handlers.onPan(dx * scale, dy * scale)
    })
    canvas.addEventListener('pointerup', (event) => {
      if (last && !last.moved) {
        const { x0, y0, span } = this.area
        handlers.onPick({
          x: x0 + (event.offsetX / canvas.clientWidth) * span,
          y: y0 + (event.offsetY / canvas.clientHeight) * span,
        })
      }
      last = null
      canvas.style.cursor = ''
    })
  }

  /** Draws the overview around `center`, framing the visible area [topLeft, bottomRight]; `chunks` draws the board. Returns
   *  whether the scale is still gliding (another frame is needed). */
  draw(
    center: Point,
    { topLeft, bottomRight }: { topLeft: Point; bottomRight: Point },
    chunks: (ctx: CanvasRenderingContext2D, a: Point, b: Point) => void,
  ) {
    const canvas = this.canvas
    const pixelRatio = devicePixelRatio
    const size = canvas.clientWidth * pixelRatio
    if (canvas.width !== size) canvas.width = canvas.height = size
    const ctx = context2d(canvas)

    this.target = stepSpan(this.target, Math.max(bottomRight.x - topLeft.x, bottomRight.y - topLeft.y))
    const span = this.drawn ? smoothSpan(this.area.span, this.target) : this.target
    this.drawn = true
    const x0 = center.x - span / 2
    const y0 = center.y - span / 2
    this.area = { x0, y0, span }
    const scale = size / span

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, size, size)
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale)
    ctx.imageSmoothingEnabled = true
    chunks(ctx, { x: x0, y: y0 }, { x: x0 + span, y: y0 + span })
    outline(ctx, { ...topLeft, w: bottomRight.x - topLeft.x, h: bottomRight.y - topLeft.y }, (2 * pixelRatio) / scale)
    return span !== this.target
  }
}
