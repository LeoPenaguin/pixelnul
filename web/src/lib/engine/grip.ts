// A template being placed: what a press grabs (a corner handle or its inside) and where a drag takes it. Pure maths.
import type { Box, Point } from './camera'
import { onBoard } from '../template'

const HANDLE_HIT_PX = 8 // CSS px from a handle's centre that still grab it

export const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const // top left, then clockwise: a corner's index is its handle

/** What a press on a template being placed grabs: a corner (index in CORNERS) resizes it, its inside moves it. */
export type Grip = number | 'move'

/** What a press at world point p grabs on box, at this zoom; null: nothing. */
export function gripAt(box: Box, point: Point, zoom: number): Grip | null {
  // A small template (or zoomed out) would be all corners: they get a third of its side at most, the middle moves.
  const radius = Math.min(HANDLE_HIT_PX / zoom, Math.min(box.w, box.h) / 3)
  const corner = CORNERS.findIndex(
    ([fx, fy]) =>
      Math.abs(point.x - (box.x + fx * box.w)) <= radius && Math.abs(point.y - (box.y + fy * box.h)) <= radius,
  )
  if (corner >= 0) return corner
  return point.x >= box.x && point.x < box.x + box.w && point.y >= box.y && point.y < box.y + box.h ? 'move' : null
}

/** A drag on a template: what it grabbed, where, and the template's box then. */
export type Drag = { grip: Grip; from: Point; orig: Box }

/** Where a drag takes the template with the pointer at p, kept on the board (`half`: half the world's size): moved by
 *  whole pixels, or resized from a corner with the opposite one fixed, keeping its proportions (at least 1 pixel wide,
 *  at most the world's width). */
export function dragTo(drag: Drag, point: Point, half: Point): Box {
  const box = dragged(drag, point, 2 * half.x)
  return { ...box, ...onBoard(box, half) }
}

function dragged({ grip, from, orig: original }: Drag, point: Point, maxWidth: number): Box {
  if (grip === 'move')
    return { ...original, x: Math.round(original.x + point.x - from.x), y: Math.round(original.y + point.y - from.y) }
  const [fx, fy] = CORNERS[grip]
  const [ax, ay] = [original.x + (1 - fx) * original.w, original.y + (1 - fy) * original.h]
  const scale = Math.max(Math.abs(point.x - ax) / original.w, Math.abs(point.y - ay) / original.h)
  const width = Math.min(Math.max(1, Math.round(original.w * scale)), maxWidth)
  const height = (original.h * width) / original.w
  return { x: fx ? ax : ax - width, y: fy ? ay : Math.round(ay - height), w: width, h: height }
}

/** The CSS cursor over a grip: diagonal arrows along the corner's diagonal. */
export function gripCursor(grip: Grip) {
  if (grip === 'move') return 'move'
  return grip % 2 ? 'nesw-resize' : 'nwse-resize'
}
