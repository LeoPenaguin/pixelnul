// The player's template tool: the template, its bar, and every change made to it. App.svelte wires it to the board.
import type { Box, Point } from './lib/engine/camera'
import { readImage, type Picture } from './lib/picture'
import {
  loadTemplate,
  onBoard,
  pixelate,
  saveTemplate,
  shareTemplate,
  sharedPlace,
  type Template,
  type TemplateChange,
} from './lib/template'
import { unscale } from './lib/unscale'

const TEMPLATE_WIDTH = 100 // board pixels: a new template's width at most (a photo is thousands wide)

/** The template, and the image it was made from: resizing starts from it (after a reload, from the template). */
export type SourcedTemplate = Template & { source: Picture }

export type TemplateToolDeps = {
  half: () => Point // half the world's size
  colors: () => string[] // the flattened palette
  center: () => Point // the pixel at the view centre, where a new template lands
  announce: (text: string) => void
  reveal: (box: Box) => void // brings the template into view, once its bar is drawn
}

const size = (picture: Picture) => `${String(picture.width)} × ${String(picture.height)}`

export class TemplateTool {
  template = $state.raw<SourcedTemplate | null>(null)
  open = $state(false) // the bar is shown
  dragged = $state.raw<Box | null>(null) // the template while dragged on the board: its bar follows

  constructor(private deps: TemplateToolDeps) {}

  /** The template the bar or the board acts on: they only show their tools while there is one. */
  private get current(): SourcedTemplate {
    if (!this.template) throw new Error('no template')
    return this.template
  }

  /** The template remembered in this browser, if any; left while placing, it is laid where it was. */
  load = async () => {
    const saved = await loadTemplate(this.deps.colors())
    if (saved) this.template = { ...saved, placing: false, source: saved.picture }
  }

  /** Every change goes through here: the template stays on the board (arrows, typed position, resizing, shared file). */
  private set(template: SourcedTemplate | null) {
    const half = this.deps.half()
    this.template = template && {
      ...template,
      ...onBoard({ x: template.x, y: template.y, w: template.picture.width, h: template.picture.height }, half),
    }
    saveTemplate(this.template)
  }

  private pixelate(source: Picture, width: number) {
    return pixelate(source, Math.min(width, 2 * this.deps.half().x), this.deps.colors())
  }

  /** A new template, from any image: in palette colours, centred on the view, to be placed. Blown-up pixel art is
   *  brought back to its own pixels and kept at that size (up to the board's width); anything else is sized down.
   *  Resolves to a refusal, or null. */
  importFile = async (file: File) => {
    let image
    try {
      image = await readImage(file)
    } catch {
      return 'Image illisible'
    }
    const unscaled = unscale(image)
    const source = unscaled ?? image
    const shared = sharedPlace(file.name) // shared by another player: laid where they laid it
    const picture = this.pixelate(source, shared?.width ?? Math.min(source.width, unscaled ? Infinity : TEMPLATE_WIDTH))
    const center = this.deps.center()
    const { x, y } = shared ?? { x: center.x - (picture.width >> 1), y: center.y - (picture.height >> 1) }
    this.set({ source, picture, x, y, placing: true, hidden: false })
    if (shared) this.deps.announce(`Modèle partagé placé en ${String(x)}, ${String(y)}`)
    else if (unscaled) this.deps.announce(`Pixel art de ${size(picture)} pixels détecté : place-le sur la toile`)
    else this.deps.announce('Modèle ajouté : place-le sur la toile')
    return null
  }

  /** A change from the bar or the board; only while there is a template. */
  change = ({ width, ...change }: TemplateChange) => {
    const current = this.current
    const resized = width && width !== current.picture.width
    const picture = resized ? this.pixelate(current.source, width) : current.picture
    this.set({ ...current, ...change, picture })
    if (resized) this.deps.announce(`Modèle de ${size(picture)} pixels`)
    if (change.placing === false) this.deps.announce(`Modèle posé en ${String(current.x)}, ${String(current.y)}`)
  }

  /** Opens the bar: with a template, shown, back to being placed by hand, and brought into view. */
  show = () => {
    this.open = true
    if (!this.template) return
    this.set({ ...this.template, placing: true, hidden: false })
    const { x, y, picture } = this.template
    this.deps.reveal({ x, y, w: picture.width, h: picture.height })
  }

  /** Closes the bar (the cross, Escape, Enter, a click off the template): changes apply as they are made, it only
   *  lays the template where it is. */
  close = () => {
    if (this.template?.placing) this.change({ placing: false })
    this.open = false
  }

  /** The palette's template button. */
  toggleBar = () => {
    if (this.open) this.close()
    else this.show()
  }

  /** « Supprimer »: no template, the bar stays and offers to pick another image. */
  remove = () => {
    this.set(null)
    this.deps.announce('Modèle supprimé')
  }

  /** The eye: hides or shows the laid template; not while it is being edited. */
  toggle = () => {
    if (!this.template || this.open) return
    this.set({ ...this.template, hidden: !this.template.hidden })
    this.deps.announce(this.template.hidden ? 'Modèle masqué' : 'Modèle affiché')
  }

  /** M: the eye, or with no template yet, the bar to pick one. */
  key = () => {
    if (this.template || this.open) this.toggle()
    else this.show()
  }

  /** Placing: the arrows move the template instead of the cursor. */
  nudge = (dx: number, dy: number) => {
    const current = this.current
    this.change({ x: current.x + dx, y: current.y + dy })
    const { x, y } = this.current // where it went: the board's edge stops it
    this.deps.announce(`Modèle en ${String(x)}, ${String(y)}`)
  }

  share = async () => {
    const said = await shareTemplate(this.current, location.origin)
    if (said) this.deps.announce(said)
  }
}
