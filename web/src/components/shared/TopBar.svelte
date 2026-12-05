<!-- Bar at the top centre, over the board, while a board tool is on (report, zones, template): its name, what to do,
     the tool's buttons, what the last action did, and the close cross. While it changes what a click on the board
     does (`mode`), a frame in the accent colour goes round the whole screen: hard to miss. -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import CloseButton from './CloseButton.svelte'

  type Props = {
    label: string
    text: string
    live?: boolean // the text changes as the user acts: read it out
    status?: string // what the last action did; empty: no line
    mode?: boolean // a click on the board does something else than painting
    onclose?: () => void // the close cross; none: the tool's own buttons end it
    children?: Snippet // the tool's buttons; none: only the cross
    footer?: Snippet // a part of its own, under a rule
  }
  const { label, text, live = false, status = '', mode = true, onclose, children, footer }: Props = $props()
</script>

{#if mode}<div class="mode-frame" aria-hidden="true"></div>{/if}
<div class="panel bar sheet" role="region" aria-label={label}>
  {#if onclose}<CloseButton onclick={onclose} />{/if}
  <h2 class="title pixel">{label}</h2>
  <p class="font-normal" role={live ? 'status' : undefined}>{text}</p>
  {#if children}<div class="mt-2 flex flex-wrap items-center gap-1.5">{@render children()}</div>{/if}
  {#if status}<small class="mt-2 block text-sm" role="status">{status}</small>{/if}
  {#if footer}<div class="footer">{@render footer()}</div>{/if}
</div>

<style>
  .bar {
    top: 32px; /* clear of the screen edge: it drops in, it is not a toolbar */
    left: 50%;
    translate: -50% 0;
    width: max-content; /* left: 50% alone would cap it at half the screen */
    max-width: calc(100vw - 40px);
    padding: var(--pad-y) var(--pad-x); /* .sheet's, like the dialogs */
    animation: drop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); /* overshoots a little: hard to miss */
  }
  .footer {
    margin: var(--pad-y) calc(-1 * var(--pad-x)) 0;
    padding: var(--pad-y) var(--pad-x) 0;
    border-top: var(--stroke) solid var(--ink);
  }
  .mode-frame {
    position: fixed;
    inset: 0;
    border: 5px solid var(--accent);
    pointer-events: none;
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
