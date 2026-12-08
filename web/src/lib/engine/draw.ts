// Canvas drawing of the board's overlays: grid, outlines, template handles. World coordinates, zoom already applied.
import type { Box, Cam, Point, Rect, Viewport } from './camera'
import { CORNERS } from './grip'
import { pictureCanvas, type Picture } from '../picture'
import { dots } from '../template'

type Ctx = CanvasRenderingContext2D

// Lines every pixel, every 10 and every 100, darker as they get rarer: once the pixel lines are too dense,
// the others still tell where you are. Only the two finest that fit are drawn: three is too busy.
// min: CSS px between two lines, below which the level is not drawn (landmarks need more room than pixels).
const GRID_LEVELS = [
  { step: 1, min: 6, color: 'rgba(0,0,0,0.05)' },
  { step: 10, min: 16, color: 'rgba(0,0,0,0.08)' },
  { step: 100, min: 16, color: 'rgba(0,0,0,0.12)' },
]
// A template's dots: a third of a pixel, half a pixel once zoomed out below FAR_ZOOM (CSS px per board pixel), where a
// third would be under 2 px. Never the whole pixel: it would look painted.
const NEAR_CELLS = 3
const FAR_CELLS = 2
const FAR_ZOOM = 6
const GHOST_ALPHA = 0.5 // the whole picture under the dots while a template is placed: what it will look like painted
const HANDLE_PX = 10 // CSS px: the corner handles of a template being placed
// The size of a template being placed, in a pill on the bottom edge of its frame (the top edge near the bottom of
// the screen). CSS px.
const SIZE_HEIGHT = 22
const SIZE_PAD = 8
const SIZE_FONT = '600 13px "Space Grotesk Variable", system-ui, sans-serif'
const SELECTION = 'rgba(0,0,0,0.3)' // zones to paint over: darkened, so that any colour shows through
export const BACKGROUND = '#e5e5e5' // outside the world; same as the page background in app.css (no flash on load)

// The UI stays monochrome: only the board is in colour. A black outline doubled with white
// stays readable on any pixel, black included.
export function outline(ctx: Ctx, { x, y, w, h }: Box, width: number, radius = 0) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.lineWidth = width * 2
  ctx.strokeStyle = '#fff'
  ctx.stroke()
  ctx.lineWidth = width
  ctx.strokeStyle = '#000'
  ctx.stroke()
}

/** Sizes the canvas to its CSS box at the screen's pixel ratio, and paints it with the background. */
export function clearCanvas(ctx: Ctx, { w, h }: Viewport, pixelRatio: number) {
  const { canvas } = ctx
  if (canvas.width !== w * pixelRatio || canvas.height !== h * pixelRatio) {
    canvas.width = w * pixelRatio
    canvas.height = h * pixelRatio
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

/** The grid over the visible area, only inside the world: the area around it stays plain. */
export function drawGrid(
  ctx: Ctx,
  zoom: number,
  { topLeft, bottomRight }: { topLeft: Point; bottomRight: Point },
  half: Point,
) {
  ctx.lineWidth = 1 / zoom
  const [x0, x1] = [Math.max(topLeft.x, -half.x), Math.min(bottomRight.x, half.x)]
  const [y0, y1] = [Math.max(topLeft.y, -half.y), Math.min(bottomRight.y, half.y)]
  for (const { step, color } of GRID_LEVELS.filter((level) => level.step * zoom >= level.min).slice(0, 2)) {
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

/** The frame, corner handles and size of a template being placed; `bottom`: the world y of the screen's bottom. */
export function drawHandles(ctx: Ctx, box: Box, cam: Cam, bottom: number) {
  outline(ctx, box, 2 / cam.zoom)
  const handle = HANDLE_PX / cam.zoom
  for (const [fx, fy] of CORNERS) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(box.x + fx * box.w - handle / 2, box.y + fy * box.h - handle / 2, handle, handle)
    ctx.lineWidth = 2 / cam.zoom
    ctx.strokeStyle = '#000'
    ctx.strokeRect(box.x + fx * box.w - handle / 2, box.y + fy * box.h - handle / 2, handle, handle)
  }
  drawSize(ctx, box, cam.zoom, bottom) // over the frame
}

/** « w × h » in board pixels (rounded while a corner is dragged), centred on the box's bottom edge, or on its top
 *  edge if it would go off screen. Drawn in CSS px, whatever the zoom. */
function drawSize(ctx: Ctx, box: Box, zoom: number, bottom: number) {
  const text = `${String(Math.round(box.w))} × ${String(Math.round(box.h))}`
  const below = box.y + box.h + SIZE_HEIGHT / 2 / zoom <= bottom
  ctx.save()
  ctx.translate(box.x + box.w / 2, below ? box.y + box.h : box.y)
  ctx.scale(1 / zoom, 1 / zoom)
  ctx.font = SIZE_FONT
  const metrics = ctx.measureText(text)
  const width = metrics.width + 2 * SIZE_PAD
  const top = -SIZE_HEIGHT / 2
  ctx.beginPath()
  ctx.roundRect(-width / 2, top, width, SIZE_HEIGHT, SIZE_HEIGHT / 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#000'
  ctx.stroke()
  ctx.fillStyle = '#000'
  ctx.textAlign = 'center'
  // The ink centred, not the font's box: digits have no descender, 'middle' would set them high.
  ctx.fillText(text, 0, (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2)
  ctx.restore()
}

/** What is marked on the board: moderation zones and their pending corner, the targeted pixel, a jump's target. */
export type Marks = { rects: Rect[]; corner: Point | null; hover: Point | null; target: Point | null }

export function drawMarks(ctx: Ctx, zoom: number, { rects, corner, hover, target }: Marks) {
  for (const rect of rects) {
    const box = { x: rect.x0, y: rect.y0, w: rect.x1 - rect.x0 + 1, h: rect.y1 - rect.y0 + 1 }
    ctx.fillStyle = SELECTION
    ctx.fillRect(box.x, box.y, box.w, box.h)
    outline(ctx, box, 2 / zoom)
  }
  if (corner) outline(ctx, { ...corner, w: 1, h: 1 }, 4 / zoom)
  if (hover) outline(ctx, { ...hover, w: 1, h: 1 }, 2 / zoom)
  // Rounded like the panels (8 CSS px), at most a circle when zoomed out.
  if (target) outline(ctx, { x: target.x - 0.5, y: target.y - 0.5, w: 2, h: 2 }, 3 / zoom, Math.min(8 / zoom, 1))
}

/** A template ready to draw: the picture, its dots at both sizes, where it lies, and whether it is being placed
 *  (framed, with handles, the picture faintly under the dots; dragging it moves or resizes it). */
export type TemplateLayer = {
  whole: OffscreenCanvas
  near: OffscreenCanvas
  far: OffscreenCanvas
  box: Box
  editing: boolean
}

export function templateLayer(picture: Picture, at: Point, editing: boolean): TemplateLayer {
  return {
    whole: pictureCanvas(picture),
    near: pictureCanvas(dots(picture, NEAR_CELLS)),
    far: pictureCanvas(dots(picture, FAR_CELLS)),
    box: { ...at, w: picture.width, h: picture.height },
    editing,
  }
}

/** The template's dots, stretched to `box` (where a drag takes it; its own box otherwise). */
export function drawTemplate(ctx: Ctx, zoom: number, layer: TemplateLayer, box: Box) {
  if (layer.editing) {
    ctx.globalAlpha = GHOST_ALPHA
    ctx.drawImage(layer.whole, box.x, box.y, box.w, box.h)
    ctx.globalAlpha = 1
  }
  const [image, cells] = zoom < FAR_ZOOM ? [layer.far, FAR_CELLS] : [layer.near, NEAR_CELLS]
  const shift = ((1 - 1 / cells) / 2) * (box.w / layer.box.w)
  ctx.drawImage(image, box.x + shift, box.y + shift, box.w, box.h)
}
