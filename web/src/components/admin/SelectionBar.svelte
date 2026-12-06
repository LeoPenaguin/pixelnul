<!-- Moderation, while zones are drawn on the board: what is selected, fill it in the chosen colour or erase it (white,
     never painted, no history left), start over, stop. -->
<script lang="ts">
  import { area, type Point, type Rect } from '../../lib/engine/camera'
  import { plural } from '../../lib/format'
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'

  type Props = {
    rects: Rect[]
    corner: Point | null // first corner of a zone drawn by clicks
    colorName: string // the colour chosen in the toolbar
    onfill: () => Promise<string | null> // resolves to a refusal
    onerase: () => Promise<string | null> // likewise
    onclear: () => void
    ondone: () => void
  }
  const { rects, corner, colorName, onfill, onerase, onclear, ondone }: Props = $props()

  let status = $state('')
  let busy = $state(false)

  // Read out on every change: a screen reader follows the drawing.
  const summary = $derived.by(() => {
    if (corner) return `Premier coin en ${String(corner.x)}, ${String(corner.y)} : choisir le coin opposé`
    if (rects.length === 0) return 'Glisser sur la toile pour tracer une zone, ou choisir deux coins (clic ou Entrée)'
    return `${plural(rects.length, 'zone')} · ${plural(
      rects.reduce((sum, rect) => sum + area(rect), 0),
      'pixel',
    )}`
  })

  async function run(action: () => Promise<string | null>, done: string) {
    busy = true
    status = (await action()) ?? done
    busy = false
  }
</script>

<TopBar label="Zones à repeindre" text={summary} live {status} onclose={ondone}>
  <Button variant="primary" onclick={() => void run(onfill, 'Zones repeintes')} disabled={busy || rects.length === 0}>
    {`Remplir en ${colorName}`}
  </Button>
  <Button
    variant="destructive"
    onclick={() => void run(onerase, 'Zones effacées')}
    disabled={busy || rects.length === 0}
  >
    Effacer
  </Button>
  <Button onclick={onclear} disabled={rects.length === 0}>Retirer les zones</Button>
</TopBar>
