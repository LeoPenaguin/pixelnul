<!-- The welcome tour's picture: a sketch of the screen, in the real components' style (inert), and the house cat,
     bottom left, reaching out with a pointer on a rubber arm. WelcomeDialog plays it: it measures the controls
     through `centre`, moves `hand`, and changes `scene`. -->
<script lang="ts" module>
  const CELL = 12 // board pixel, CSS px
  // A small drawing on the board, in cells around its centre (the cat paints next to it: PAINT).
  const DRAWING = [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [0, 1],
  ]
</script>

<script lang="ts">
  import Plus from '~icons/mingcute/add-fill'
  import Flag from '~icons/mingcute/flag-1-fill'
  import Grid from '~icons/mingcute/grid-3x3-fill'
  import Minus from '~icons/mingcute/minimize-fill'
  import type { Point } from '../../lib/engine/camera'
  import type { QuotaRules } from '../../lib/quota'
  import { PAINT, type Scene } from '../../lib/welcome'
  import ReportBar from '../report/ReportBar.svelte'
  import Toolbar from '../paint/Toolbar.svelte'
  import { Button } from '../ui/button'
  import { Separator } from '../ui/separator'

  type Props = {
    rows: string[][] // the palette sample (none before the configuration loads)
    quota: QuotaRules | null
    report: boolean // reports are on: the flag shows
    scene: Scene
    hand: Point | null // the fingertip; null: still hidden in the cat
    thumb: boolean // the step is done: a thumbs up
    ring: Point | null // where the last tap landed
    taps: number // tap count: replays the press and the ring
  }
  const { rows, quota, report, scene, hand, thumb, ring, taps }: Props = $props()

  const FINGER = { x: 12, y: 2 } // fingertip, from the hand's top left (CSS px)
  const WRIST = { x: 13, y: 24 } // where the arm meets the hand, likewise
  const SAG = 22 // px: the rubber arm hangs below the straight line
  const noop = () => undefined // the copies' buttons: inert, they do nothing

  let wrap = $state<HTMLElement>()
  const colors = $derived(rows.flat())

  /** Centre of the element matching `selector` (a control, or a board cell: `[data-cell="x,y"]`), in the
   *  scene's CSS px. */
  export function centre(selector: string): Point {
    const r = wrap?.querySelector(selector)?.getBoundingClientRect()
    const w = wrap?.getBoundingClientRect()
    return r && w ? { x: r.left - w.left + r.width / 2, y: r.top - w.top + r.height / 2 } : { x: 0, y: 0 }
  }

  /** Where the arm comes out: the cat's lower right side, from behind it. */
  export function shoulder(): Point {
    const c = centre('.cat')
    return { x: c.x + 14, y: c.y + 12 }
  }

  /** Where the hand rests between steps: up and to the right of the cat, close to it. */
  export function rest(): Point {
    const c = centre('.cat')
    return { x: c.x + 40, y: c.y - 42 }
  }
</script>

<!-- A picture only: the dialog's text says the same thing. The copy is inert: nothing to click or focus. -->
<div class="scene" bind:this={wrap} aria-hidden="true">
  <!-- The screen, with only what the cat uses: the real toolbar and report bar, the navigation buttons it taps
       (same parts as NavControls), plain panels for the rest. Shrunk by the interface size setting. -->
  <div class="stage" inert>
    <div class="board" class:zoomed={scene.zoom} class:grid={scene.grid}>
      {#each DRAWING as [x, y] (`${String(x)},${String(y)}`)}
        <span
          data-cell={`${String(x)},${String(y)}`}
          style:translate={`${String(x * CELL)}px ${String(y * CELL)}px`}
          style:background="var(--red)"
        ></span>
      {/each}
      {#each PAINT as [x, y] (`${String(x)},${String(y)}`)}
        {@const p = scene.pixels.find((q) => q.x === x && q.y === y)}
        <span
          data-cell={`${String(x)},${String(y)}`}
          class:painted={p}
          style:translate={`${String(x * CELL)}px ${String(y * CELL)}px`}
          style:background={p ? colors[p.c] : 'transparent'}
        ></span>
      {/each}
    </div>
    <div class="panel site"></div>
    <div class="panel minimap"></div>
    {#if scene.aiming}<ReportBar oncancel={noop} />{/if}
    <!-- The snapshot is read only with a quota (no burst, no gauge). -->
    {#if rows.length}
      <Toolbar
        {rows}
        color={scene.c}
        open={scene.palette}
        {quota}
        snapshot={{ n: Number(quota?.burst) - scene.used, at: 0 }}
        now={0}
      />
    {/if}
    <div class="panel controls">
      <Button variant="ghost" size="icon-lg" aria-label="Zoomer"><Plus class="size-5.5" /></Button>
      <Button variant="ghost" size="icon-lg" aria-label="Dézoomer"><Minus class="size-5.5" /></Button>
      <Separator />
      {#if report}
        <Button variant="ghost" size="icon-lg" aria-label="Signaler un dessin" aria-pressed={scene.aiming}>
          <Flag class="size-5.5" />
        </Button>
      {/if}
      <Button variant="ghost" size="icon-lg" aria-label="Grille" aria-pressed={scene.grid}>
        <Grid class="size-5.5" />
      </Button>
    </div>
  </div>
  <!-- The rubber arm, behind the cat: out of its side, sagging a little. And a ring where the finger lands. -->
  <svg class="overlay">
    {#if hand}
      {@const from = shoulder()}
      {@const to = { x: hand.x - FINGER.x + WRIST.x, y: hand.y - FINGER.y + WRIST.y }}
      {@const d = `M${String(from.x)} ${String(from.y)}Q${String((from.x + to.x) / 2)} ${String(Math.max(from.y, to.y) + SAG)} ${String(to.x)} ${String(to.y)}`}
      <path class="arm" {d} />
      <path class="arm fur" {d} />
    {/if}
    {#key taps}
      {#if ring}<circle class="ring" cx={ring.x} cy={ring.y} r="6" />{/if}
    {/key}
  </svg>
  <!-- The house cat, bottom left, over the screen's edge. -->
  <img class="cat" src="/favicon.svg" alt="" width="40" height="40" />
  {#if hand}
    <!-- The hand: a pointing finger, then a thumbs up once the step is done. -->
    <span class="hand" style:translate={`${String(hand.x - FINGER.x)}px ${String(hand.y - FINGER.y)}px`}>
      {#if thumb}
        <span class="press thumb">👍</span>
      {:else}
        {#key taps}
          <span class="press">👆</span>
        {/key}
      {/if}
    </span>
  {/if}
</div>

<style>
  /* Room bottom left for the cat, which overlaps the screen's corner. */
  .scene {
    position: relative;
    padding: 0 0 14px 22px;
    margin-bottom: 16px;
  }
  .stage {
    position: relative;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border: var(--stroke) solid var(--ink);
    border-radius: 8px;
    background: var(--paper);
    transform: translateZ(0); /* a containing block for the panels' position: fixed */
    --ui-scale: 0.7; /* the interface size setting, to fit the dialog */
  }
  .board {
    position: absolute;
    inset: 0;
    transition: scale 400ms ease-out;
  }
  .board.zoomed {
    scale: 1.6;
  }
  /* The grid, as the real board draws it: a line every pixel, on the pixels' edges. */
  .board::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      repeating-linear-gradient(90deg, rgb(0 0 0 / 0.08) 0 1px, transparent 1px 12px) calc(50% - 6px) 0,
      repeating-linear-gradient(180deg, rgb(0 0 0 / 0.08) 0 1px, transparent 1px 12px) 0 calc(50% - 6px);
    opacity: 0;
    transition: opacity 300ms;
  }
  .board.grid::after {
    opacity: 1;
  }
  .board span {
    position: absolute;
    top: calc(50% - 6px);
    left: calc(50% - 6px);
    width: 12px;
    height: 12px;
  }
  .painted {
    animation: pop 250ms ease-out;
  }
  @keyframes pop {
    from {
      scale: 0;
    }
  }
  /* The palette closes on its own once a colour is picked: no close button. */
  .stage :global(#palette-panel .close-x) {
    display: none;
  }
  /* Plain panels where the cat does nothing: the site panel, the minimap. */
  .site {
    top: 12px;
    left: 12px;
    width: 72px; /* narrow: the report bar fits between it and the minimap, on a phone too */
    height: 40px;
  }
  .minimap {
    top: 12px;
    right: 12px;
    width: 72px;
    height: 72px;
  }
  /* As in NavControls. */
  .controls {
    right: 12px;
    bottom: 16px;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .cat {
    position: absolute;
    left: 0;
    bottom: 0;
    image-rendering: pixelated;
  }
  .overlay {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  /* The rubber arm: an ink outline under the cat's fur colour. */
  .arm {
    fill: none;
    stroke: var(--ink);
    stroke-width: 5;
    stroke-linecap: round;
  }
  .arm.fur {
    stroke: #a0703f; /* the cat's fur */
    stroke-width: 2.5;
  }
  .ring {
    fill: none;
    stroke: var(--active);
    stroke-width: 2;
    opacity: 0;
    transform-box: fill-box;
    transform-origin: center;
    animation: ring 500ms ease-out;
  }
  @keyframes ring {
    from {
      opacity: 1;
      scale: 0.5;
    }
    to {
      opacity: 0;
      scale: 2.5;
    }
  }
  .hand {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
  }
  .press {
    display: block;
    width: 26px;
    height: 26px;
    font-size: 24px;
    line-height: 26px;
    text-align: center;
    transform-origin: 12px 2px;
    animation: press 250ms;
  }
  .thumb {
    transform-origin: center;
    animation: thumb 400ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  @keyframes thumb {
    from {
      scale: 0.4;
      rotate: -30deg;
    }
  }
  @keyframes press {
    50% {
      scale: 0.85;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .scene * {
      transition: none !important;
      animation: none !important;
    }
  }
</style>
