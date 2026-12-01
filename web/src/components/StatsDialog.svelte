<!-- World statistics: key figures, colours on the board, the day's top players, the most disputed pixel. Nothing moves, so nothing to tone down for reduced motion. -->
<script lang="ts">
  import { fetchStats, type Stats } from '../lib/api'
  import { colorName } from '../lib/colors'
  import { fmt, plural } from '../lib/format'
  import { colorShares, paintedShare, pct } from '../lib/stats'
  import Swatch from './paint/Swatch.svelte'
  import Modal from './shared/Modal.svelte'
  import PixelCat from './shared/PixelCat.svelte'
  import { Button } from './ui/button'

  type Props = { colors: string[]; onjump: (x: number, y: number) => void }
  const { colors, onjump }: Props = $props()

  const LISTED_COLORS = 8 // under the bar; the rest is too small to be worth a line

  let modal: { open: () => void; close: () => void }
  let stats = $state<Stats | null>(null)
  let failed = $state(false)

  /** Opens on fresh figures (the server recomputes them at most every 10 s). */
  export async function open() {
    failed = false
    modal.open()
    try {
      stats = await fetchStats()
    } catch {
      failed = true
    }
  }
</script>

<Modal bind:this={modal} title="Statistiques">
  {#if failed}
    <div class="mood">
      <PixelCat mood="lost" size={40} />
      <p class="hint note" role="alert">Impossible de charger les statistiques pour le moment.</p>
    </div>
  {:else if !stats}
    <p class="hint note" role="status">Chargement…</p>
  {:else}
    {@const s = stats}
    {@const shares = colorShares(s.colors)}
    <div class="tiles">
      <div class="tile first"><span class="big">{fmt(s.placed)}</span><span>pixels posés</span></div>
      <!-- The site's name: a painted pixel is no longer « nul ». -->
      <div class="tile"><span class="big">{paintedShare(s)}</span><span>de pixels pas nuls</span></div>
    </div>

    <h3>Couleurs sur la toile</h3>
    {#if shares.length}
      <div class="stack" role="group" aria-label="Répartition des couleurs">
        {#each shares as { c, share } (c)}
          {@const label = `${colorName(colors[c])} ${pct(share)}`}
          <span
            class="segment"
            role="img"
            aria-label={label}
            title={label}
            style:flex-grow={share}
            style:background={colors[c]}
          ></span>
        {/each}
      </div>
      <ul class="colors" aria-label="Couleurs les plus présentes">
        {#each shares.slice(0, LISTED_COLORS) as { c, share } (c)}
          <li>
            <Swatch color={colors[c]} />
            <span class="name">{colorName(colors[c])}</span>
            <span class="pct">{pct(share)}</span>
          </li>
        {/each}
      </ul>
      <p class="hint note">Sans compter le blanc du fond.</p>
    {:else}
      <div class="mood">
        <PixelCat mood="sleepy" size={40} />
        <p class="hint note">Aucun pixel posé pour l'instant.</p>
      </div>
    {/if}

    {#if s.top.length}
      <h3>Top du jour</h3>
      <ol class="top">
        {#each s.top as p, i (p.pseudo)}
          <li>
            <span class="rank">{i + 1}</span>
            <span class="name">{p.pseudo}</span>
            <span class="pct">{plural(p.n, 'pixel')}</span>
          </li>
        {/each}
      </ol>
    {/if}

    {#if s.hottest}
      {@const h = s.hottest}
      <h3>Pixel le plus disputé</h3>
      <div class="hot">
        <Swatch color={colors[h.c]} class="size-6" />
        <span>{`${String(h.x)}, ${String(h.y)} · changé ${fmt(h.changes)} fois`}</span>
        <Button
          class="ml-auto"
          size="sm"
          onclick={() => {
            modal.close()
            onjump(h.x, h.y)
          }}
        >
          Y aller
        </Button>
      </div>
    {/if}
  {/if}
</Modal>

<style>
  .note {
    margin: 0;
  }
  /* The cat beside an empty or failed state; room above it for its sign. */
  .mood {
    display: flex;
    gap: 14px;
    align-items: center;
    padding-top: 12px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin-bottom: 4px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 8px 10px;
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);
    color: var(--ink);
  }
  .first {
    background: var(--highlight);
  }
  .big {
    font-size: var(--text-lg);
    font-weight: var(--font-weight-bold);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* One bar, a segment per colour, ink between them so white and pale colours still read. */
  .stack {
    display: flex;
    height: 24px;
    overflow: hidden;
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
  }
  .segment {
    flex-basis: 0;
    min-width: 2px;
  }
  .segment + .segment {
    border-left: 2px solid var(--ink);
  }
  .colors {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 6px 16px;
    margin: 10px 0 6px;
    padding: 0;
    list-style: none;
  }
  .colors li {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .name {
    font-weight: var(--font-weight-normal);
  }
  .pct {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .top {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 4px 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .top li {
    display: contents;
  }
  .rank {
    min-width: 2ch;
    color: var(--muted-foreground);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .hot {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
  }
</style>
