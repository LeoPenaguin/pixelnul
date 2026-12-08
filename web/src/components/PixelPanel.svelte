<!-- Top-left panel: coordinates of the targeted pixel; its colour, and the one the template wants there; who painted it
     and when. Kept short: the change count is only announced to screen readers. -->
<script lang="ts">
  import type { PixelInfo } from '../lib/api'
  import { colorName } from '../lib/colors'
  import type { Point } from '../lib/engine/camera'
  import { roughly } from '../lib/time'
  import ArrowRight from '~icons/mingcute/arrow-right-fill'
  import Swatch from './paint/Swatch.svelte'

  type Props = {
    position: Point // targeted pixel, or view centre
    info: PixelInfo | null // history of `position`, once loaded
    color: string | null // hex colour of that pixel, with `info`
    now: number
    wanted?: string | null // hex colour the player's template wants on `position`; null: none
  }
  const { position, info, color, now, wanted = null }: Props = $props()
  const name = $derived(color ? colorName(color) : '')
</script>

<div class="panel pixel">
  <p class="coords">
    <b>X</b><span>{position.x}</span>
    <b>Y</b><span>{position.y}</span>
  </p>
  {#if info ?? wanted}
    <div class="info">
      <p class="row">
        {#if info}
          {#if color}<Swatch {color} class="size-4.5" />{/if}
          <strong>{(info.lastChange ?? info.c) ? name : 'Jamais posé'}</strong>
        {/if}
        {#if wanted && color === wanted}
          <span class="sr-only">conforme au modèle</span>
        {:else if wanted}
          <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
          <span class="sr-only">modèle :</span>
          <!-- Drawn like the template on the board: the pixel's colour, the wanted colour as a dot in the middle. -->
          <i class="mark" style:background={color} style:--dot={wanted}></i>
          <strong>{colorName(wanted)}</strong>
        {/if}
      </p>
      {#if info?.lastChange}
        <span class="note">
          {[roughly(info.lastChange, now), info.by && `par ${info.by}`].filter(Boolean).join(' ')}
        </span>
      {:else if info?.c}
        <span class="note">Posé avant le suivi des changements</span>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* Positioned by App, in the top-left column. */
  .pixel {
    position: static;
    --pad-x: 10px;
    max-width: 260px; /* fits its content; long pseudos and colour names wrap past this */
    padding: 8px var(--pad-x);
  }
  /* Small touch screens: no hover to target a pixel and little room; the board is navigated by hand. */
  @media (pointer: coarse) and (max-width: 640px) {
    .pixel {
      display: none;
    }
  }
  .coords {
    display: flex;
    gap: 4px;
    align-items: center;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .coords span {
    min-width: 5ch;
  }
  b,
  strong {
    font-weight: var(--font-weight-bold);
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 8px calc(-1 * var(--pad-x)) 0;
    padding: 8px var(--pad-x) 0;
    border-top: var(--stroke) solid var(--ink);
    line-height: 1.25;
    overflow-wrap: anywhere; /* long pseudos wrap instead of widening the panel */
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin: 0;
  }
  .note {
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);
    color: var(--muted-foreground);
  }
  .mark {
    position: relative;
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border: 2px solid var(--ink);
    border-radius: 3px;
    background: var(--paper);
  }
  /* Half the pixel, as the board draws it zoomed out (FAR_CELLS): a third would be a speck at this size. */
  .mark::after {
    content: '';
    position: absolute;
    inset: 25%;
    background: var(--dot);
  }
</style>
