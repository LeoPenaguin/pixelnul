// Board engine: camera, animations, mouse / touch / wheel / minimap input, Canvas2D rendering.
// Independent of Svelte: App.svelte only wires it up.
import type { Config } from '../api'
import {
  HOME,
  clampCam,
  clampPixel,
  chunkRange,
  clampZoom,
  ease,
  flightStart,
  inWorld,
  interpolate,
  keepVisible,
  rectFrom,
  toWorld,
  zoomAround,
  type Cam,
  type Point,
  type Rect,
} from './camera'
import { context2d } from './canvas'
import { Chunks } from './chunks'
import { MINIMAP_SPAN, smoothSpan, stepSpan } from './minimap'
import type { Picture } from '../stamp'
import { dots, onBoard, type Template } from '../template'

const DRAG_THRESHOLD = 4 // px: below this, it is a click
// A template's dots: a third of a pixel, half a pixel once zoomed out below FAR_ZOOM (CSS px per board pixel), where a
// third would be under 2 px. Never the whole pixel: it would look painted.
const NEAR_CELLS = 3
const FAR_CELLS = 2
const FAR_ZOOM = 6
const HANDLE_PX = 10 // CSS px: the corner handles of a template being placed
const HANDLE_HIT_PX = 8 // CSS px from a handle's centre that still grab it
const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const // top left, then clockwise: a corner's index is its handle

export type Box = { x: number; y: number; w: number; h: number }
/** What a press on a template being placed grabs: a corner (index in CORNERS) resizes it, its inside moves it. */
type Grip = number | 'move'
// Lines every pixel, every 10 and every 100, darker as they get rarer: once the pixel lines are too dense,
// the others still tell where you are. Only the two finest that fit are drawn: three is too busy.
// min: CSS px between two lines, below which the level is not drawn (landmarks need more room than pixels).
const GRID_LEVELS = [
  { step: 1, min: 6, color: 'rgba(0,0,0,0.05)' },
  { step: 10, min: 16, color: 'rgba(0,0,0,0.08)' },
  { step: 100, min: 16, color: 'rgba(0,0,0,0.12)' },
]
const ANIM_MS = 450
const TARGET_MS = 2500 // highlight duration after a jump
const BACKGROUND = '#e5e5e5' // outside the world; same as the page background in app.css (no flash on load)
const SELECTION = 'rgba(0,0,0,0.3)' // zones to paint over: darkened, so that any colour shows through

// The UI stays monochrome: only the board is in colour. A black outline doubled with white
// stays readable on any pixel, black included.
function outline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, width: number, radius = 0) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.lineWidth = width * 2
  ctx.strokeStyle = '#fff'
  ctx.stroke()
  ctx.lineWidth = width
  ctx.strokeStyle = '#000'
  ctx.stroke()
}

function offscreen(p: Picture) {
  const c = new OffscreenCanvas(p.width, p.height)
  context2d(c).putImageData(new ImageData(p.data, p.width, p.height), 0, 0)
  return c
}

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
  private template: {
    near: OffscreenCanvas
    far: OffscreenCanvas
    x: number
    y: number
    width: number
    height: number
    editing: boolean // being placed: framed, with handles; dragging it moves or resizes it
  } | null = null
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
  private minimap?: HTMLCanvasElement
  private mini = { x0: 0, y0: 0, span: MINIMAP_SPAN[0] as number } // world area shown by the minimap
  private miniTarget: number = MINIMAP_SPAN[0] // target step; `mini.span` glides towards it
  private half: Point // half the world size (see camera.ts)
  private canPaint = true // false: no pixel left, or offline

  constructor(
    private canvas: HTMLCanvasElement,
    private cfg: Config,
  ) {
    this.ctx = context2d(canvas)
    this.half = { x: cfg.worldWidth / 2, y: cfg.worldHeight / 2 }
    this.board = new Chunks(cfg, this.redraw)
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointerleave', this.leave)
    canvas.addEventListener('pointercancel', this.cancel)
    canvas.addEventListener('wheel', this.wheel, { passive: false })
    new ResizeObserver(this.redraw).observe(canvas)
  }

  private get vp() {
    return { w: this.canvas.clientWidth, h: this.canvas.clientHeight }
  }

  /** Screen coordinates (CSS px) → world coordinates. */
  toWorld(sx: number, sy: number) {
    return toWorld(this.cam, this.vp, sx, sy)
  }

  /** Sets the camera without animation (clamped to the world and allowed zooms). */
  setCam(cam: Cam) {
    this.stopAnim()
    this.cam = clampCam({ ...cam, zoom: clampZoom(cam.zoom) }, this.half)
    this.redraw()
  }

  setPixel(x: number, y: number, c: number) {
    this.board.setPixel(x, y, c)
  }

  /** Reloads every chunk (after a reconnection, pixels may have been missed). */
  reload() {
    this.board.clear()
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
    const p = clampPixel({ x, y }, this.half)
    const zoom = Math.max((this.anim?.to ?? this.cam).zoom, HOME.zoom)
    this.animateTo({ x: p.x + 0.5, y: p.y + 0.5, zoom }, () => {
      this.target = { x: p.x, y: p.y }
      this.targetTimer = setTimeout(() => this.clearTarget(), TARGET_MS)
    })
  }

  /** Animates to show a box whole, centred in the band of the view left free between `top` and `bottom` (CSS px
   *  covered by bars): zoomed out as needed, in no further than now (or the default zoom), so a tiny template does
   *  not fill the screen. */
  showBox(b: Box, top = 0, bottom = 0) {
    this.clearTarget()
    const fit = Math.min(this.vp.w / b.w, (this.vp.h - top - bottom) / b.h) * 0.8 // room for the handles
    const zoom = clampZoom(Math.min(fit, Math.max(this.cam.zoom, HOME.zoom)))
    const y = b.y + b.h / 2 - (top - bottom) / 2 / zoom // the camera sits at the screen centre, the box mid-band
    this.animateTo(clampCam({ x: b.x + b.w / 2, y, zoom }, this.half))
  }

  /** Animated zoom around the centre (buttons, keyboard). Rapid presses add up. */
  zoomBy(factor: number) {
    const base = this.anim?.to ?? this.cam
    this.animateTo({ ...base, zoom: clampZoom(base.zoom * factor) }, this.anim?.done)
  }

  /** Keyboard cursor: targets a pixel and moves the view just enough to keep it visible. */
  setCursor(x: number, y: number): Point {
    const p = clampPixel({ x, y }, this.half)
    this.stopAnim()
    this.clearTarget()
    this.hover = { x: p.x, y: p.y }
    this.cam = clampCam(keepVisible(this.cam, this.vp, this.hover), this.half)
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
  mark(p: Point) {
    if (this.corner) {
      this.setRects([...this.rects, rectFrom(this.corner, p)])
      return
    }
    this.corner = p
    this.onSelect()
    this.redraw()
  }

  /** The player's template over the board, top-left on x, y, as dots at any zoom; null: none. `placing`: framed,
   *  with corner handles, moved and resized by hand. */
  setTemplate(t: Pick<Template, 'picture' | 'x' | 'y' | 'placing'> | null) {
    this.edit = null
    this.overGrip = null
    this.template = t && {
      near: offscreen(dots(t.picture, NEAR_CELLS)),
      far: offscreen(dots(t.picture, FAR_CELLS)),
      x: t.x,
      y: t.y,
      width: t.picture.width,
      height: t.picture.height,
      editing: t.placing,
    }
    this.redraw()
  }

  /** Whether a click can paint right now: shown by the cursor. */
  setCanPaint(v: boolean) {
    this.canPaint = v
    this.updateCursor()
  }

  /** Attaches the minimap: it follows the camera; dragging in it pans the view, clicking animates there. */
  setMinimap(m: HTMLCanvasElement) {
    this.minimap = m
    // Relative to the gesture (not absolute): the minimap moves with the view without running away.
    let last: { x: number; y: number; moved: boolean } | null = null
    m.addEventListener('pointerdown', (e) => {
      m.setPointerCapture(e.pointerId)
      this.stopAnim()
      last = { x: e.clientX, y: e.clientY, moved: false }
    })
    m.addEventListener('pointermove', (e) => {
      if (!last) return
      const dx = e.clientX - last.x
      const dy = e.clientY - last.y
      if (!last.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      last = { x: e.clientX, y: e.clientY, moved: true }
      m.style.cursor = 'grabbing'
      const k = this.mini.span / m.clientWidth
      this.clearTarget()
      this.cam = clampCam({ ...this.cam, x: this.cam.x + dx * k, y: this.cam.y + dy * k }, this.half)
      this.redraw()
    })
    m.addEventListener('pointerup', (e) => {
      if (last && !last.moved) {
        const { x0, y0, span } = this.mini
        this.animateTo({
          x: x0 + (e.offsetX / m.clientWidth) * span,
          y: y0 + (e.offsetY / m.clientHeight) * span,
          zoom: this.cam.zoom,
        })
      }
      last = null
      m.style.cursor = ''
    })
    this.redraw()
  }

  /** Immediate zoom around a screen point (wheel, pinch: already continuous). */
  zoomAt(factor: number, sx: number, sy: number) {
    this.stopAnim()
    this.cam = clampCam(zoomAround(this.cam, factor, this.vp, sx, sy), this.half)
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
    this.cam = flightStart(this.cam, to, this.vp)
    this.anim = { from: { ...this.cam }, to, t0: performance.now(), done }
    this.redraw()
  }

  private stopAnim() {
    this.anim = null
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
    const a = this.anim
    if (!a) return
    const t = Math.min(1, (performance.now() - a.t0) / ANIM_MS)
    this.cam = interpolate(a.from, a.to, ease(t))
    if (t < 1) {
      this.redraw()
      return
    }
    this.anim = null
    a.done?.()
  }

  private draw = () => {
    this.frame = 0
    this.stepAnim()
    const { canvas, ctx, cam } = this
    const dpr = devicePixelRatio
    const { w, h } = this.vp
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const z = cam.zoom * dpr
    ctx.setTransform(z, 0, 0, z, (w / 2 - cam.x * cam.zoom) * dpr, (h / 2 - cam.y * cam.zoom) * dpr)
    ctx.imageSmoothingEnabled = false
    const tl = this.toWorld(0, 0)
    const br = this.toWorld(w, h)
    this.drawChunks(ctx, tl, br)
    const t = this.template
    // While dragged, it is drawn stretched to where it goes; the app sizes it for real on release.
    const box = t && (this.edit?.box ?? { x: t.x, y: t.y, w: t.width, h: t.height })
    if (t && box) {
      const [img, cells] = cam.zoom < FAR_ZOOM ? [t.far, FAR_CELLS] : [t.near, NEAR_CELLS]
      const shift = ((1 - 1 / cells) / 2) * (box.w / t.width)
      ctx.drawImage(img, box.x + shift, box.y + shift, box.w, box.h)
    }

    if (this.showGrid) {
      ctx.lineWidth = 1 / cam.zoom
      // Only inside the world: the area around it stays plain.
      const { half } = this
      const [x0, x1] = [Math.max(tl.x, -half.x), Math.min(br.x, half.x)]
      const [y0, y1] = [Math.max(tl.y, -half.y), Math.min(br.y, half.y)]
      for (const { step, color } of GRID_LEVELS.filter((l) => l.step * cam.zoom >= l.min).slice(0, 2)) {
        ctx.strokeStyle = color
        ctx.beginPath()
        for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
          ctx.moveTo(x, y0)
          ctx.lineTo(x, y1)
        }
        for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
          ctx.moveTo(x0, y)
          ctx.lineTo(x1, y)
        }
        ctx.stroke()
      }
    }
    if (t?.editing && box) {
      outline(ctx, box.x, box.y, box.w, box.h, 2 / cam.zoom)
      const s = HANDLE_PX / cam.zoom
      for (const [fx, fy] of CORNERS) {
        ctx.fillStyle = '#fff'
        ctx.fillRect(box.x + fx * box.w - s / 2, box.y + fy * box.h - s / 2, s, s)
        ctx.lineWidth = 2 / cam.zoom
        ctx.strokeStyle = '#000'
        ctx.strokeRect(box.x + fx * box.w - s / 2, box.y + fy * box.h - s / 2, s, s)
      }
    }
    for (const r of this.sketch ? [...this.rects, this.sketch] : this.rects) {
      const [rw, rh] = [r.x1 - r.x0 + 1, r.y1 - r.y0 + 1]
      ctx.fillStyle = SELECTION
      ctx.fillRect(r.x0, r.y0, rw, rh)
      outline(ctx, r.x0, r.y0, rw, rh, 2 / cam.zoom)
    }
    if (this.corner) outline(ctx, this.corner.x, this.corner.y, 1, 1, 4 / cam.zoom)
    if (this.hover) outline(ctx, this.hover.x, this.hover.y, 1, 1, 2 / cam.zoom)
    // Rounded like the panels (8 CSS px), at most a circle when zoomed out.
    if (this.target)
      outline(ctx, this.target.x - 0.5, this.target.y - 0.5, 2, 2, 3 / cam.zoom, Math.min(8 / cam.zoom, 1))

    this.drawMinimap(tl, br)
    this.onView({ x: Math.floor(cam.x), y: Math.floor(cam.y) })
  }

  /** Draws the ready chunks covering area [a, b] (world coordinates) and loads the others.
   *  Border chunks stick out of the world: drawing is clipped to it. */
  private drawChunks(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
    const S = this.cfg.chunkSize
    const { half } = this
    ctx.save()
    ctx.beginPath()
    ctx.rect(-half.x, -half.y, 2 * half.x, 2 * half.y)
    ctx.clip()
    const range = (lo: number, hi: number, h: number) => {
      const [first, last] = chunkRange(h, S)
      return [Math.max(Math.floor(lo / S), first), Math.min(Math.floor(hi / S), last)]
    }
    const [cx0, cx1] = range(a.x, b.x, half.x)
    const [cy0, cy1] = range(a.y, b.y, half.y)
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.board.get(cx, cy)
        if (c) ctx.drawImage(c, cx * S, cy * S)
      }
    }
    ctx.restore()
  }

  /** Overview centred on the camera; the rectangle shows what is visible. */
  private drawMinimap(tl: Point, br: Point) {
    const m = this.minimap
    if (!m) return
    const dpr = devicePixelRatio
    const size = m.clientWidth * dpr
    if (m.width !== size) m.width = m.height = size
    const mctx = context2d(m)

    this.miniTarget = stepSpan(this.miniTarget, Math.max(br.x - tl.x, br.y - tl.y))
    const span = smoothSpan(this.mini.span, this.miniTarget)
    if (span !== this.miniTarget) this.redraw() // transition in progress
    const x0 = this.cam.x - span / 2
    const y0 = this.cam.y - span / 2
    this.mini = { x0, y0, span }
    const k = size / span

    mctx.setTransform(1, 0, 0, 1, 0, 0)
    mctx.fillStyle = BACKGROUND
    mctx.fillRect(0, 0, size, size)
    mctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
    mctx.imageSmoothingEnabled = true
    this.drawChunks(mctx, { x: x0, y: y0 }, { x: x0 + span, y: y0 + span })
    outline(mctx, tl.x, tl.y, br.x - tl.x, br.y - tl.y, (2 * dpr) / k)
  }

  /** Pixel under a pointer event (possibly outside the world). */
  private cellAt(e: PointerEvent): Point {
    const p = this.toWorld(e.offsetX, e.offsetY)
    return { x: Math.floor(p.x), y: Math.floor(p.y) }
  }

  private updateHover(e: PointerEvent) {
    const cell = this.cellAt(e)
    const next = inWorld(cell, this.half) ? cell : null
    const h = this.hover
    if (h === next || (next && h?.x === next.x && h.y === next.y)) return
    this.hover = next
    this.onHover(next)
    this.redraw()
  }

  /** What a press at world point p would grab on the template being placed, and where it is; null: nothing. */
  private gripAt(p: Point): { grip: Grip; box: Box } | null {
    const t = this.template
    if (!t?.editing) return null
    const box = { x: t.x, y: t.y, w: t.width, h: t.height }
    // A small template (or zoomed out) would be all corners: they get a third of its side at most, the middle moves.
    const r = Math.min(HANDLE_HIT_PX / this.cam.zoom, Math.min(box.w, box.h) / 3)
    const corner = CORNERS.findIndex(
      ([fx, fy]) => Math.abs(p.x - (box.x + fx * box.w)) <= r && Math.abs(p.y - (box.y + fy * box.h)) <= r,
    )
    if (corner >= 0) return { grip: corner, box }
    return p.x >= box.x && p.x < box.x + box.w && p.y >= box.y && p.y < box.y + box.h ? { grip: 'move', box } : null
  }

  /** Where the dragged template goes with the pointer at p, kept on the board. */
  private dragBox(ed: { grip: Grip; from: Point; orig: Box }, p: Point): Box {
    const b = this.dragTo(ed, p)
    return { ...b, ...onBoard(b.x, b.y, b.w, b.h, this.half.x, this.half.y) }
  }

  /** Moved by whole pixels, or resized from a corner with the opposite one fixed, keeping its proportions (at least
   *  1 pixel wide, at most the world's width). */
  private dragTo(ed: { grip: Grip; from: Point; orig: Box }, p: Point): Box {
    const o = ed.orig
    if (ed.grip === 'move') return { ...o, x: Math.round(o.x + p.x - ed.from.x), y: Math.round(o.y + p.y - ed.from.y) }
    const [fx, fy] = CORNERS[ed.grip]
    const [ax, ay] = [o.x + (1 - fx) * o.w, o.y + (1 - fy) * o.h]
    const scale = Math.max(Math.abs(p.x - ax) / o.w, Math.abs(p.y - ay) / o.h)
    const w = Math.min(Math.max(1, Math.round(o.w * scale)), this.cfg.worldWidth)
    const h = (o.h * w) / o.w
    return { x: fx ? ax : ax - w, y: fy ? ay : Math.round(ay - h), w, h }
  }

  private endEdit() {
    this.edit = null
    this.onTemplateDrag(null)
  }

  /** Distance and midpoint of the two fingers. */
  private measurePinch() {
    const [a, b] = [...this.fingers.values()] as [Point, Point]
    return { dist: Math.hypot(b.x - a.x, b.y - a.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
  }

  private down = (e: PointerEvent) => {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.fingers.size === 2) {
      // A second finger: the gesture becomes a pinch, the first finger neither paints nor draws.
      this.canvas.setPointerCapture(e.pointerId)
      this.drag = null
      this.sketch = null
      if (this.edit) this.endEdit()
      this.pinch = this.measurePinch()
      this.redraw()
      return
    }
    if (this.drag || this.edit || this.pinch) return
    this.canvas.setPointerCapture(e.pointerId)
    const at = this.toWorld(e.offsetX, e.offsetY)
    const hit = e.button === 0 ? this.gripAt(at) : null
    if (hit) {
      this.edit = { id: e.pointerId, grip: hit.grip, from: at, orig: hit.box, box: hit.box }
      this.updateCursor()
      return
    }
    // Selecting: the main button draws, the others still pan.
    const from = this.selecting && e.button === 0 ? clampPixel(this.cellAt(e), this.half) : null
    this.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, from }
  }

  private move = (e: PointerEvent) => {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pinch && this.fingers.size === 2 && this.fingers.has(e.pointerId)) {
      const last = this.pinch
      const next = this.measurePinch()
      // Zoom around the last midpoint, then move it to the new one: the board stays under the fingers.
      this.zoomAt(next.dist / last.dist, last.mx, last.my)
      const { x, y, zoom } = this.cam
      this.cam = clampCam({ x: x - (next.mx - last.mx) / zoom, y: y - (next.my - last.my) / zoom, zoom }, this.half)
      this.pinch = next
      return
    }
    const ed = this.edit
    if (ed?.id === e.pointerId) {
      ed.box = this.dragBox(ed, this.toWorld(e.offsetX, e.offsetY))
      this.onTemplateDrag(ed.box)
      this.redraw()
      return
    }
    const d = this.drag
    if (d?.id === e.pointerId) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > DRAG_THRESHOLD) d.moved = true
      if (d.moved && d.from) {
        this.sketch = rectFrom(d.from, clampPixel(this.cellAt(e), this.half))
        this.redraw()
      } else if (d.moved) {
        this.stopAnim()
        this.clearTarget()
        const { x, y, zoom } = this.cam
        this.cam = clampCam({ x: x - (e.clientX - d.lx) / zoom, y: y - (e.clientY - d.ly) / zoom, zoom }, this.half)
        this.redraw()
      }
      d.lx = e.clientX
      d.ly = e.clientY
    }
    this.updateHover(e)
    this.overGrip = this.gripAt(this.toWorld(e.offsetX, e.offsetY))?.grip ?? null
    this.updateCursor()
  }

  // The cursor says what the pointer would do: pointing hand (CSS) = a click paints, crosshair = a drag draws a
  // zone, grab = outside the world (dragging is all there is), not-allowed = a click paints nothing; on a template
  // being placed, move or resize.
  private updateCursor() {
    const { style } = this.canvas
    const grip = this.edit ? this.edit.grip : this.overGrip
    if (this.selecting) style.cursor = 'crosshair'
    else if (grip !== null) style.cursor = grip === 'move' ? 'move' : grip % 2 ? 'nesw-resize' : 'nwse-resize'
    else if (this.drag?.moved) style.cursor = 'grabbing'
    else if (!this.hover) style.cursor = 'grab'
    else style.cursor = this.canPaint ? '' : 'not-allowed'
  }

  private up = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId)
    if (this.pinch) {
      // Lifting a finger ends the pinch; the one left does nothing until it is lifted too.
      if (!this.fingers.size) this.pinch = null
      return
    }
    const ed = this.edit
    if (ed?.id === e.pointerId) {
      this.endEdit()
      this.updateCursor()
      const b = ed.box
      if (b !== ed.orig) this.onTemplateChange(b.x, b.y, b.w)
      return
    }
    const d = this.drag
    if (d?.id !== e.pointerId) return
    this.drag = null
    this.updateCursor()
    if (this.sketch) {
      const zone = this.sketch
      this.sketch = null
      this.setRects([...this.rects, zone])
    } else if (!d.moved && e.button === 0) {
      const cell = this.cellAt(e)
      if (!inWorld(cell, this.half)) return
      if (this.selecting) this.mark(cell)
      else this.onPlace(cell.x, cell.y)
    }
  }

  /** The browser took the pointer over (e.g. a system gesture): forget it, paint nothing. */
  private cancel = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId)
    if (!this.fingers.size) this.pinch = null
    if (this.drag?.id === e.pointerId) this.drag = null
    if (this.edit?.id === e.pointerId) this.endEdit()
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
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    // Some mice count in lines or pages; one wheel notch is ~100 px.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.vp.h : 1
    if (e.ctrlKey || e.metaKey) {
      // Clamped per event: one wheel notch = ×1.5 at most, trackpad pinch stays fine-grained.
      const d = Math.max(-40, Math.min(40, e.deltaY * unit))
      this.zoomAt(Math.exp(-d * 0.01), e.offsetX, e.offsetY)
      return
    }
    this.stopAnim()
    const { x, y, zoom } = this.cam
    this.cam = clampCam({ x: x + (e.deltaX * unit) / zoom, y: y + (e.deltaY * unit) / zoom, zoom }, this.half)
    this.redraw()
  }
}
