<!-- Bar at the top centre, over the board, while a board tool is on (report, zones, stickers): what to do, the
     tool's buttons, and what the last action did. -->
<script lang="ts">
  import type { Snippet } from 'svelte'

  type Props = {
    label: string
    text: string
    live?: boolean // the text changes as the user acts: read it out
    status?: string // none: no status line
    children: Snippet
  }
  const { label, text, live = false, status, children }: Props = $props()
</script>

<div class="panel bar" role="region" aria-label={label}>
  <p class="mb-2 font-normal" role={live ? 'status' : undefined}>{text}</p>
  <div class="flex flex-wrap items-center gap-1.5">{@render children()}</div>
  {#if status !== undefined}<small class="mt-1.5 block min-h-lh text-sm" role="status">{status}</small>{/if}
</div>

<style>
  .bar {
    top: 12px;
    left: 50%;
    translate: -50% 0;
    max-width: calc((100vw - 24px) / var(--ui-scale, 1));
    padding: 8px 10px;
    animation: drop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); /* overshoots a little: hard to miss */
  }
  @keyframes drop {
    from {
      opacity: 0;
      translate: -50% -24px;
      scale: 0.9;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }
  }
</style>
