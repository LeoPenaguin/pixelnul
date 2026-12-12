// Board engine: camera, animations, mouse / touch / wheel / minimap input, Canvas2D rendering.
// Independent of Svelte: App.svelte only wires it up.
import type { Config } from '../api'
import {
  HOME,
  clampCam,
  clampPixel,
  clampZoom,
  DRAG_THRESHOLD,
  ease,
  flightStart,
  inWorld,
  interpolate,
  keepVisible,
  pinchOf,
  rectFrom,
  toWorld,
  worldTransform,
  zoomAround,
  type Box,
  type Cam,
  type Point,
  type Rect,
} from './camera'
import { context2d } from './canvas'
import { Chunks } from './chunks'
import { clearCanvas, drawGrid, drawHandles, drawMarks, drawTemplate, templateLayer, type TemplateLayer } from './draw'
import { dragTo, gripAt, gripCursor, type Grip } from './grip'
import { Minimap } from './minimap'
import type { Template } from '../template'

const ANIM_MS = 450
const TARGET_MS = 2500 // highlight duration after a jump

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class World {
  cam: Cam = { ...HOME }
  /** Pixel under the mouse or targeted by the keyboard cursor. */
  hover: Point | null = null
  showGrid = true
  onHover: (p: Point | null) => void = () => undefined
  onPlace: (x: number, y: number) => void = () => undefined
  /** Pixel at the screen centre, on every frame. */
  onView: (center: Point) => void = () => undefined
  /** Moderation: a drag or two clicks (or Enter on two pixels) draw zones, instead of panning and painting. */
  selecting = false
  rects: Rect[] = []
  private template: TemplateLayer | null = null
  private edit: { id: number; grip: Grip; from: Point; orig: Box; box: Box } | null = null // template being dragged
  private overGrip: Grip | null = null // under the pointer, for the cursor
  /** The template was moved or resized by hand: its new top-left pixel and width. */
  onTemplateChange: (x: number, y: number, width: number) => void = () => undefined
  /** While the template is dragged, where it is (h may be fractional while resizing); null once the drag ends. */
  onTemplateDrag: (box: Box | null) => void = () => undefined
  corner: Point | null = null // first corner of a zone drawn by clicks
  /** The zones or the pending corner changed. */
  onSelect: () => void = () => undefined

  private ctx: CanvasRenderingContext2D
  private board: Chunks
  private frame = 0
  private anim: { from: Cam; to: Cam; t0: number; done?: () => void } | null = null
  private target: Point | null = null // jump target, briefly highlighted
  private targetTimer: ReturnType<typeof setTimeout> | undefined
  private drag: {
    id: number
    sx: number
    sy: number
    lx: number
    ly: number
    moved: boolean
    from: Point | null // start pixel of a zone being drawn; null: the drag pans
  } | null = null
  private sketch: Rect | null = null // zone being dragged
  private fingers = new Map<number, Point>() // pointers down on the board, screen coordinates
  private pinch: { dist: number; mx: number; my: number } | null = null // last two-finger measure
  private minimap?: Minimap
  private half: Point // half the world size (see camera.ts)
  private canPaint = true // false: no pixel left, or offline

  constructor(
    private canvas: HTMLCanvasElement,
    private config: Config,
  ) {
    this.ctx = context2d(canvas)
    this.half = { x: config.worldWidth / 2, y: config.worldHeight / 2 }
    this.board = new Chunks(config, this.redraw)
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointerleave', this.leave)
    canvas.addEventListener('pointercancel', this.cancel)
    canvas.addEventListener('wheel', this.wheel, { passive: false })
    new ResizeObserver(this.redraw).observe(canvas)
  }

  private get viewport() {
    return { w: this.canvas.clientWidth, h: this.canvas.clientHeight }
  }

  /** Screen coordinates (CSS px) → world coordinates. */
  toWorld(sx: number, sy: number) {
    return toWorld(this.cam, this.viewport, sx, sy)
  }

  /** Sets the camera without animation (clamped to the world and allowed zooms). */
  setCam(cam: Cam) {
    this.anim = null
    this.cam = clampCam({ ...cam, zoom: clampZoom(cam.zoom) }, this.half)
    this.redraw()
  }

  setPixel(x: number, y: number, c: number) {
    this.board.setPixel(x, y, c)
  }

  /** Reloads every chunk in place (once connected, pixels may have been missed), or only the one holding `at`. */
  reload(at?: Point) {
    this.board.reload(at)
  }

  setGrid(on: boolean) {
    this.showGrid = on
    this.redraw()
  }

  /** Animates back to 0, 0 at the default zoom. */
  recenter() {
    this.clearTarget()
    this.animateTo({ ...HOME })
  }

  /** Animates to a pixel, then briefly highlights it. */
  jumpTo(x: number, y: number) {
    this.clearTarget()
    const pixel = clampPixel({ x, y }, this.half)
    const zoom = Math.max((this.anim?.to ?? this.cam).zoom, HOME.zoom)
    this.animateTo({ x: pixel.x + 0.5, y: pixel.y + 0.5, zoom }, () => {
      this.target = { x: pixel.x, y: pixel.y }
      this.targetTimer = setTimeout(() => this.clearTarget(), TARGET_MS)
    })
  }

  /** Animates to show a box whole, centred in the band of the view left free between `top` and `bottom` (CSS px
   *  covered by bars): zoomed out as needed, in no further than now (or the default zoom), so a tiny template does
   *  not fill the screen. */
  showBox(box: Box, top = 0, bottom = 0) {
    this.clearTarget()
    const fit = Math.min(this.viewport.w / box.w, (this.viewport.h - top - bottom) / box.h) * 0.8 // room for the handles
    const zoom = clampZoom(Math.min(fit, Math.max(this.cam.zoom, HOME.zoom)))
    const y = box.y + box.h / 2 - (top - bottom) / 2 / zoom // the camera sits at the screen centre, the box mid-band
    this.animateTo(clampCam({ x: box.x + box.w / 2, y, zoom }, this.half))
  }

  /** Animated zoom around the centre (buttons, keyboard). Rapid presses add up. */
  zoomBy(factor: number) {
    const base = this.anim?.to ?? this.cam
    this.animateTo({ ...base, zoom: clampZoom(base.zoom * factor) }, this.anim?.done)
  }

  /** Keyboard cursor: targets a pixel and moves the view just enough to keep it visible. */
  setCursor(x: number, y: number): Point {
    const pixel = clampPixel({ x, y }, this.half)
    this.anim = null
    this.clearTarget()
    this.hover = { x: pixel.x, y: pixel.y }
    this.cam = clampCam(keepVisible(this.cam, this.viewport, this.hover), this.half)
    this.redraw()
    return this.hover
  }

  /** Enters or leaves the selection mode, with no zone. */
  setSelecting(on: boolean) {
    this.selecting = on
    this.setRects([])
    this.updateCursor()
  }

  /** Replaces the zones and drops the pending corner. */
  setRects(rects: Rect[]) {
    this.rects = rects
    this.corner = null
    this.onSelect()
    this.redraw()
  }

  /** Selection: the first corner waits, the second one closes a zone. */
  mark(pixel: Point) {
    if (this.corner) {
      this.setRects([...this.rects, rectFrom(this.corner, pixel)])
      return
    }
    this.corner = pixel
    this.onSelect()
    this.redraw()
  }

  /** The player's template over the board, top-left on x, y, as dots at any zoom; null: none. `placing`: framed,
   *  with corner handles, moved and resized by hand. */
  setTemplate(template: Pick<Template, 'picture' | 'x' | 'y' | 'placing'> | null) {
    this.edit = null
    this.overGrip = null
    this.template = template && templateLayer(template.picture, { x: template.x, y: template.y }, template.placing)
    this.redraw()
  }

  /** Whether a click can paint right now: shown by the cursor. */
  setCanPaint(canPaint: boolean) {
    this.canPaint = canPaint
    this.updateCursor()
  }

  /** Attaches the minimap: it follows the camera; dragging in it pans the view, clicking animates there. */
  setMinimap(minimapCanvas: HTMLCanvasElement) {
    this.minimap = new Minimap(minimapCanvas, {
      onGrab: () => {
        this.anim = null
      },
      onPan: (dx, dy) => {
        this.clearTarget()
        this.pan(dx, dy)
      },
      onPick: (point) => {
        this.animateTo({ ...point, zoom: this.cam.zoom })
      },
    })
    this.redraw()
  }

  /** Immediate zoom around a screen point (wheel, pinch: already continuous). */
  zoomAt(factor: number, sx: number, sy: number) {
    this.anim = null
    this.cam = clampCam(zoomAround(this.cam, factor, this.viewport, { x: sx, y: sy }), this.half)
    this.redraw()
  }

  /** Moves the view by dx, dy world pixels, without animation. */
  private pan(dx: number, dy: number) {
    this.cam = clampCam({ ...this.cam, x: this.cam.x + dx, y: this.cam.y + dy }, this.half)
    this.redraw()
  }

  /** Requests a render on the next frame (several requests = one render). */
  redraw = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }

  private animateTo(to: Cam, done?: () => void) {
    if (reducedMotion()) {
      this.anim = null
      this.cam = to
      this.redraw()
      done?.()
      return
    }
    this.cam = flightStart(this.cam, to, this.viewport)
    this.anim = { from: { ...this.cam }, to, t0: performance.now(), done }
    this.redraw()
  }

  private clearTarget() {
    clearTimeout(this.targetTimer)
    if (this.target) {
      this.target = null
      this.redraw()
    }
  }

  /** Advances the running animation by one step. */
  private stepAnim() {
    const animation = this.anim
    if (!animation) return
    const progress = Math.min(1, (performance.now() - animation.t0) / ANIM_MS)
    this.cam = interpolate(animation.from, animation.to, ease(progress))
    if (progress < 1) {
      this.redraw()
      return
    }
    this.anim = null
    animation.done?.()
  }

  private draw = () => {
    this.frame = 0
    this.stepAnim()
    const { ctx, cam, viewport } = this
    clearCanvas(ctx, viewport, devicePixelRatio)
    ctx.setTransform(...worldTransform(cam, viewport, devicePixelRatio))
    ctx.imageSmoothingEnabled = false
    const topLeft = this.toWorld(0, 0)
    const bottomRight = this.toWorld(viewport.w, viewport.h)
    this.board.draw(ctx, topLeft, bottomRight)
    const layer = this.template
    // While dragged, it is drawn stretched to where it goes; the app sizes it for real on release.
    const box = layer && (this.edit?.box ?? layer.box)
    if (layer && box) drawTemplate(ctx, cam.zoom, layer, box)

    if (this.showGrid) drawGrid(ctx, cam.zoom, { topLeft, bottomRight }, this.half)
    if (layer?.editing && box) drawHandles(ctx, box, cam, bottomRight.y)
    const rects = this.sketch ? [...this.rects, this.sketch] : this.rects
    drawMarks(ctx, cam.zoom, { rects, corner: this.corner, hover: this.hover, target: this.target })

    if (this.minimap?.draw(cam, { topLeft, bottomRight }, this.board.draw.bind(this.board))) this.redraw() // scale gliding
    this.onView({ x: Math.floor(cam.x), y: Math.floor(cam.y) })
  }

  /** Pixel under a pointer event (possibly outside the world). */
  private cellAt(event: PointerEvent): Point {
    const point = this.toWorld(event.offsetX, event.offsetY)
    return { x: Math.floor(point.x), y: Math.floor(point.y) }
  }

  private updateHover(event: PointerEvent) {
    const cell = this.cellAt(event)
    const next = inWorld(cell, this.half) ? cell : null
    const previous = this.hover
    if (previous === next || (next && previous?.x === next.x && previous.y === next.y)) return
    this.hover = next
    this.onHover(next)
    this.redraw()
  }

  /** What a press at world point p would grab on the template being placed; null: nothing. */
  private gripAt(point: Point): Grip | null {
    const layer = this.template
    return layer?.editing ? gripAt(layer.box, point, this.cam.zoom) : null
  }

  private endEdit() {
    this.edit = null
    this.onTemplateDrag(null)
  }

  private down = (event: PointerEvent) => {
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (this.fingers.size === 2) {
      // A second finger: the gesture becomes a pinch, the first finger neither paints nor draws.
      this.canvas.setPointerCapture(event.pointerId)
      this.drag = null
      this.sketch = null
      if (this.edit) this.endEdit()
      this.pinch = pinchOf([...this.fingers.values()] as [Point, Point])
      this.redraw()
      return
    }
    if (this.drag || this.edit || this.pinch) return
    this.canvas.setPointerCapture(event.pointerId)
    const at = this.toWorld(event.offsetX, event.offsetY)
    const grip = event.button === 0 ? this.gripAt(at) : null
    if (grip !== null && this.template) {
      const { box } = this.template
      this.edit = { id: event.pointerId, grip, from: at, orig: box, box }
      this.updateCursor()
      return
    }
    // Selecting: the main button draws, the others still pan.
    const from = this.selecting && event.button === 0 ? clampPixel(this.cellAt(event), this.half) : null
    this.drag = {
      id: event.pointerId,
      sx: event.clientX,
      sy: event.clientY,
      lx: event.clientX,
      ly: event.clientY,
      moved: false,
      from,
    }
  }

  private move = (event: PointerEvent) => {
    if (this.fingers.has(event.pointerId)) this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (this.pinch && this.fingers.size === 2 && this.fingers.has(event.pointerId)) {
      const last = this.pinch
      const next = pinchOf([...this.fingers.values()] as [Point, Point])
      // Zoom around the last midpoint, then move it to the new one: the board stays under the fingers.
      this.zoomAt(next.dist / last.dist, last.mx, last.my)
      this.pan(-(next.mx - last.mx) / this.cam.zoom, -(next.my - last.my) / this.cam.zoom)
      this.pinch = next
      return
    }
    const edit = this.edit
    if (edit?.id === event.pointerId) {
      edit.box = dragTo(edit, this.toWorld(event.offsetX, event.offsetY), this.half)
      this.onTemplateDrag(edit.box)
      this.redraw()
      return
    }
    const drag = this.drag
    if (drag?.id === event.pointerId) {
      if (Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy) > DRAG_THRESHOLD) drag.moved = true
      if (drag.moved && drag.from) {
        this.sketch = rectFrom(drag.from, clampPixel(this.cellAt(event), this.half))
        this.redraw()
      } else if (drag.moved) {
        this.anim = null
        this.clearTarget()
        this.pan(-(event.clientX - drag.lx) / this.cam.zoom, -(event.clientY - drag.ly) / this.cam.zoom)
      }
      drag.lx = event.clientX
      drag.ly = event.clientY
    }
    this.updateHover(event)
    this.overGrip = this.gripAt(this.toWorld(event.offsetX, event.offsetY))
    this.updateCursor()
  }

  // The cursor says what the pointer would do: pointing hand (CSS) = a click paints, crosshair = a drag draws a
  // zone, grab = outside the world (dragging is all there is), not-allowed = a click paints nothing; on a template
  // being placed, move or resize.
  private updateCursor() {
    const { style } = this.canvas
    const grip = this.edit ? this.edit.grip : this.overGrip
    if (this.selecting) style.cursor = 'crosshair'
    else if (grip !== null) style.cursor = gripCursor(grip)
    else if (this.drag?.moved) style.cursor = 'grabbing'
    else if (!this.hover) style.cursor = 'grab'
    else style.cursor = this.canPaint ? '' : 'not-allowed'
  }

  private up = (event: PointerEvent) => {
    this.fingers.delete(event.pointerId)
    if (this.pinch) {
      // Lifting a finger ends the pinch; the one left does nothing until it is lifted too.
      if (!this.fingers.size) this.pinch = null
      return
    }
    const edit = this.edit
    if (edit?.id === event.pointerId) {
      this.endEdit()
      this.updateCursor()
      const box = edit.box
      if (box !== edit.orig) this.onTemplateChange(box.x, box.y, box.w)
      return
    }
    const drag = this.drag
    if (drag?.id !== event.pointerId) return
    this.drag = null
    this.updateCursor()
    if (this.sketch) {
      const zone = this.sketch
      this.sketch = null
      this.setRects([...this.rects, zone])
    } else if (!drag.moved && event.button === 0) {
      const cell = this.cellAt(event)
      if (!inWorld(cell, this.half)) return
      if (this.selecting) this.mark(cell)
      else this.onPlace(cell.x, cell.y)
    }
  }

  /** The browser took the pointer over (e.g. a system gesture): forget it, paint nothing. */
  private cancel = (event: PointerEvent) => {
    this.fingers.delete(event.pointerId)
    if (!this.fingers.size) this.pinch = null
    if (this.drag?.id === event.pointerId) this.drag = null
    if (this.edit?.id === event.pointerId) this.endEdit()
    this.sketch = null
    this.updateCursor()
    this.redraw()
  }

  private leave = () => {
    if (this.drag) return
    this.hover = null
    this.onHover(null)
    this.redraw()
  }

  // Like Figma: wheel / two fingers = pan, Ctrl + wheel or pinch = zoom.
  private wheel = (event: WheelEvent) => {
    event.preventDefault()
    // Some mice count in lines or pages; one wheel notch is ~100 px.
    const unit = [1, 16, this.viewport.h][event.deltaMode] // DOM_DELTA_PIXEL, _LINE, _PAGE
    if (event.ctrlKey || event.metaKey) {
      // Clamped per event: one wheel notch = ×1.5 at most, trackpad pinch stays fine-grained.
      const delta = Math.max(-40, Math.min(40, event.deltaY * unit))
      this.zoomAt(Math.exp(-delta * 0.01), event.offsetX, event.offsetY)
      return
    }
    this.anim = null
    this.pan((event.deltaX * unit) / this.cam.zoom, (event.deltaY * unit) / this.cam.zoom)
  }
}
