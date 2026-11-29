<!-- Welcome, after the first pseudo is chosen (or replayed from "À propos"): a tour of the interface, step by step.
     On the WelcomeScene, the house cat uses each control in turn: it picks a colour and paints (the gauge empties,
     then refills), zooms, shows the grid, flags a drawing. This plays the steps; the scene carries on from step to
     step: what was done stays done. -->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import { cubicInOut } from 'svelte/easing'
  import { Tween } from 'svelte/motion'
  import { hexToRgb } from '../../lib/colors'
  import type { Point } from '../../lib/engine/camera'
  import type { QuotaRules } from '../../lib/quota'
  import { PAINT, type Scene } from '../../lib/welcome'
  import KeyCap from '../shared/KeyCap.svelte'
  import Modal from '../shared/Modal.svelte'
  import { Button } from '../ui/button'
  import { Kbd } from '../ui/kbd'
  import WelcomeScene from './WelcomeScene.svelte'

  // quota: null when unlimited. rows, color: the palette and current colour (no rows before the configuration
  // loads). report: reports are on.
  type Props = { quota: QuotaRules | null; rows: string[][]; color: number; report: boolean }
  const { quota, rows, color, report }: Props = $props()

  // at: what the finger taps (none: the action just waits, e.g. the gauge refilling). then: what it does.
  type Action = { at?: () => Point; then: (s: Scene) => void }
  type Step = { title: string; body: Snippet; actions: Action[] }

  const MOVE_MS = 600 // the hand's glide to the next control
  const PAUSE_MS = 350 // after a tap, before the next move
  const REFILL_MS = 500 // one pixel back in the gauge

  let modal: { open: () => void; close: () => void }
  type View = { centre: (selector: string) => Point; shoulder: () => Point; rest: () => Point }
  let view = $state<View>()
  let pseudo = $state('')
  let i = $state(0)

  /** Colourfulness: the spread between the strongest and weakest of red, green, blue. */
  const chroma = (hex: string) => {
    const rgb = hexToRgb(hex)
    return Math.max(...rgb) - Math.min(...rgb)
  }
  // A sample of the palette, enough to tell what it holds: its full rows, the hues lined up (light, vivid, dark).
  const sample = $derived(rows.filter((r) => r.length === Math.max(...rows.map((q) => q.length))))
  const colors = $derived(sample.flat())
  const current = $derived(Math.max(0, colors.indexOf(rows.flat()[color]))) // the user's colour, if in the sample
  // The cat picks the most vivid colour, so its pixels show (the last one on a tie).
  const choice = $derived(colors.reduce((best, hex, k) => (chroma(hex) >= chroma(colors[best]) ? k : best), 0))

  // Measured in the scene when the hand sets off (the controls only have their place once drawn); the origin once
  // the dialog has closed.
  const measure = (f: (v: View) => Point) => () => (view ? f(view) : { x: 0, y: 0 })
  const find = (selector: string) => measure((v) => v.centre(selector))
  const cell = (x: number, y: number) => find(`[data-cell="${String(x)},${String(y)}"]`)

  const steps: Step[] = $derived([
    {
      title: 'Choisis ta couleur',
      body: tools,
      actions: [
        { at: find('.tool'), then: (s: Scene) => (s.palette = true) },
        {
          at: find(`#palette-panel [role=radio]:nth-child(${String(choice + 1)})`),
          then: (s: Scene) => {
            s.palette = false
            s.c = choice
          },
        },
        ...PAINT.map(([x, y]): Action => ({
          at: cell(x, y),
          then: (s: Scene) => {
            s.pixels.push({ x, y, c: s.c })
            s.used++
          },
        })),
        ...(quota ? PAINT.map((): Action => ({ then: (s: Scene) => s.used-- })) : []), // the gauge refills
      ],
    },
    {
      title: 'Les outils',
      body: nav,
      actions: [
        { at: find('[aria-label="Zoomer"]'), then: (s: Scene) => (s.zoom = true) },
        { at: find('[aria-label="Dézoomer"]'), then: (s: Scene) => (s.zoom = false) },
        { at: find('[aria-label="Grille"]'), then: (s: Scene) => (s.grid = true) },
      ],
    },
    ...(report
      ? [
          {
            title: 'Un souci ?',
            body: flag,
            actions: [
              { at: find('[aria-label="Signaler un dessin"]'), then: (s: Scene) => (s.aiming = true) },
              { at: cell(0, 0), then: (s: Scene) => (s.aiming = false) },
            ],
          },
        ]
      : []),
  ])
  const step = $derived(steps[i])
  const last = $derived(i === steps.length - 1)

  const fresh = (): Scene => ({
    palette: false,
    c: current,
    pixels: [],
    used: 0,
    zoom: false,
    grid: false,
    aiming: false,
  })
  let scene = $state(fresh())
  let ring = $state<Point | null>(null) // where the last tap landed
  let taps = $state(0) // tap count: replays the press and the ring
  let shown = $state(false) // the hand, once placed on the cat
  let thumb = $state(false) // end of a step: the hand back by the cat, thumb up
  // The hand and the arm read the same tweened point, so the arm stays on the wrist all the way.
  const hand = new Tween({ x: 0, y: 0 }, { easing: cubicInOut })
  const shoulder = measure((v) => v.shoulder())
  const rest = measure((v) => v.rest())

  let run = 0 // the playing step's ticket: a newer one stops the older
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  /** Shows the steps before k as done, then plays step k: glide, tap, pause, and so on. */
  async function play(k: number) {
    const ticket = ++run
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches // straight to the end, no motion
    const s = fresh()
    for (const a of steps.slice(0, k).flatMap((p) => p.actions)) a.then(s)
    scene = s
    ring = null
    thumb = false
    // Each item waits its delay first; one check after each wait stops this step once another one started.
    const items: { ms: number; run: () => void }[] = [
      {
        ms: 0,
        run: () => {
          if (shown) return
          void hand.set(shoulder(), { duration: 0 }) // the first time, the hand comes out of the cat
          shown = true
        },
      },
    ]
    steps[k].actions.forEach((a, n) => {
      const { at } = a
      if (!at) {
        items.push({ ms: REFILL_MS, run: () => a.then(scene) })
        return
      }
      items.push(
        { ms: n ? PAUSE_MS : 0, run: () => void hand.set(at(), { duration: still ? 0 : MOVE_MS }) },
        {
          ms: MOVE_MS,
          run: () => {
            ring = { ...hand.target }
            taps++
            a.then(scene)
          },
        },
      )
    })
    // Done: the hand comes back by the cat and gives a thumbs up.
    items.push(
      { ms: PAUSE_MS, run: () => void hand.set(rest(), { duration: still ? 0 : MOVE_MS }) },
      { ms: MOVE_MS, run: () => (thumb = true) },
    )
    for (const item of items) {
      await wait(still ? 0 : item.ms)
      if (ticket !== run) return
      item.run()
    }
  }

  $effect(() => {
    const k = i
    untrack(() => void play(k))
    return () => run++
  })

  /** name: the pseudo to greet, '' when signed out. */
  export function open(name: string) {
    pseudo = name
    i = 0
    shown = false
    void play(0) // also when the first step was already the current one (the effect would not rerun)
    modal.open()
  }
</script>

{#snippet tools()}
  {#if pseudo}<p class="text-lg font-bold">{`Salut ${pseudo} !`}</p>{/if}
  <p>
    Ouvre la palette avec <strong>le carré</strong> (ou <Kbd><KeyCap key="C" /></Kbd>), choisis une couleur, puis clique
    sur la toile pour poser ton pixel.
  </p>
  {#if quota}<p><strong>La jauge</strong>, ce sont tes pixels : elle se recharge toute seule.</p>{/if}
{/snippet}

{#snippet nav()}
  <p>
    À droite, <strong>les outils</strong> : zoom, grille… et quelques autres à découvrir. Les raccourcis clavier :
    <Kbd><KeyCap key="?" /></Kbd>.
  </p>
{/snippet}

{#snippet flag()}
  <p>
    Un dessin à signaler ? <strong>Le drapeau</strong>, puis un clic sur le dessin. Un bug ? <strong>L'insecte</strong>.
  </p>
{/snippet}

<Modal bind:this={modal} title={step.title}>
  <WelcomeScene
    bind:this={view}
    rows={sample}
    {quota}
    {report}
    {scene}
    hand={shown ? hand.current : null}
    {thumb}
    {ring}
    {taps}
  />
  <!-- Every step's text in one cell: the dialog keeps the tallest one's height, nothing jumps. The live region
       reads the step that shows (the focus stays on the buttons). -->
  <div class="grid" aria-live="polite">
    {#each steps as s, k (s.title)}
      <div class="col-start-1 row-start-1" class:invisible={k !== i}>{@render s.body()}</div>
    {/each}
  </div>
  <div class="flex items-center justify-end gap-2">
    <span class="mr-auto text-muted-foreground tabular-nums">{`${String(i + 1)} / ${String(steps.length)}`}</span>
    <Button disabled={i === 0} onclick={() => i--}>Précédent</Button>
    {#if last}
      <Button variant="primary" onclick={() => modal.close()}>Go !</Button>
    {:else}
      <Button variant="primary" onclick={() => i++}>Suivant</Button>
    {/if}
  </div>
</Modal>

<style>
  p {
    line-height: 1.5;
  }
  /* Key words under the lime highlighter, like the keys. */
  strong {
    padding: 0 3px;
    border-radius: 3px;
    background: var(--highlight);
    font-weight: var(--font-weight-bold);
  }
</style>
