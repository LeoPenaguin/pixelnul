<!-- Moderation, while pasting stickers: pick one, then each click (or Enter) on the board pastes it centred there. -->
<script lang="ts">
  import { STICKERS } from '../../lib/stickers'
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'

  type Props = {
    picked: number // index in STICKERS
    status: string // what the last paste did
    onpick: (i: number) => void
    ondone: () => void
  }
  const { picked, status, onpick, ondone }: Props = $props()
</script>

<TopBar label="Stickers" text="Clique sur la toile pour coller le sticker choisi." {status}>
  {#each STICKERS as s, i (s.name)}
    <Button
      variant="ghost"
      size="icon-lg"
      class="aria-pressed:border-foreground"
      aria-label={s.name}
      title={s.name}
      aria-pressed={i === picked}
      onclick={() => onpick(i)}
    >
      <svg
        class="size-6 [shape-rendering:crispEdges]"
        viewBox={`0 0 ${String(Math.max(...s.rows.map((r) => r.length)))} ${String(s.rows.length)}`}
        aria-hidden="true"
      >
        {#each s.rows as row, y (y)}
          {#each row as ch, x (x)}
            {#if ch !== '.'}<rect {x} {y} width="1" height="1" fill={s.colors[ch]} />{/if}
          {/each}
        {/each}
      </svg>
    </Button>
  {/each}
  <Button variant="ghost" onclick={ondone}>Terminer</Button>
</TopBar>
