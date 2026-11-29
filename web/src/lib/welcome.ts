// Welcome tour: what the sketch of the screen shows (WelcomeScene), changed by each step (WelcomeDialog).

export type Scene = {
  palette: boolean // the palette is open
  c: number // current colour, in the sample of the palette the scene shows
  pixels: { x: number; y: number; c: number }[] // painted, in board cells
  used: number // pixels spent from the gauge
  zoom: boolean
  grid: boolean
  aiming: boolean // picking the drawing to report
}

/** Where the cat paints, in board cells around the centre: next to the drawing already there. */
export const PAINT = [
  [3, -1],
  [4, -1],
  [4, 0],
]
