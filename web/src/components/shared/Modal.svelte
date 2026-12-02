<!-- Modal shell shared by the dialogs: shadcn's Dialog (focus trap, Escape, click outside, focus restored),
     in the panels' look. The content only exists while open. -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import * as Dialog from '../ui/dialog'

  // initialFocus: element to focus on open (default: the first focusable one, the close button).
  // wide: room for two columns on a large screen. aside: shown left of the title and the next element (a picture).
  type Props = {
    title: string
    children: Snippet
    initialFocus?: () => HTMLElement | undefined
    wide?: boolean
    aside?: Snippet
  }
  const { title, children, initialFocus, wide = false, aside }: Props = $props()
  let shown = $state(false)
  let opener: Element | null = null // the button that opened it: shown "on" while open

  export function open() {
    opener = document.activeElement?.closest('[aria-haspopup=dialog]') ?? null
    opener?.setAttribute('aria-expanded', 'true')
    shown = true
  }

  export function close() {
    shown = false
    closed()
  }

  // Also bits-ui's onOpenChange, only called when the user closes it (no trigger opens it).
  function closed() {
    opener?.removeAttribute('aria-expanded')
    opener = null
  }

  function autofocus(e: Event) {
    const el = initialFocus?.()
    if (!el) return
    e.preventDefault()
    el.focus()
  }
</script>

<Dialog.Root bind:open={shown} onOpenChange={closed}>
  <Dialog.Content class={['panel modal', wide && 'wide']} onOpenAutoFocus={autofocus}>
    <!-- The body scrolls, not the panel: the close cross straddles its corner. -->
    <div class={['body', aside && 'with-aside']}>
      {#if aside}<div class="aside">{@render aside()}</div>{/if}
      <Dialog.Title class="title pixel">{title}</Dialog.Title>
      {@render children()}
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* Always inside the screen, 16 px from its edges, scrolling when taller. */
  :global(.modal) {
    max-width: min(440px, calc(100vw - 32px));
  }
  /* Dialogs are for reading: bigger text than the board's panels (.panel says 13 px). */
  :global(.panel.modal) {
    font-size: var(--text-base);
    line-height: 1.5;
  }
  :global(.modal.wide) {
    max-width: min(720px, calc(100vw - 32px));
  }
  .body {
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    overscroll-behavior: contain;
    --pad-x: 18px;
    padding: 16px var(--pad-x);
  }
  /* With an aside: it spans the title and the element after it; anything further takes the full width. */
  .with-aside {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 14px;
    align-items: center;
  }
  .with-aside > :global(:nth-child(n + 4)) {
    grid-column: 1 / -1;
  }
  .aside {
    grid-row: span 2;
  }
  .with-aside :global(.title) {
    align-self: end;
    margin-bottom: 6px;
  }
  :global(.modal) :global(.title) {
    margin: 4px 8px 16px 0;
    font-size: 28px; /* 4 screen pixels per font pixel */
    line-height: 1.2;
  }
  /* Section titles of every dialog; the first one sits right under the title. */
  :global(.modal) :global(h3) {
    margin: 22px 0 8px;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-bold);
  }
  :global(.modal .title + h3) {
    margin-top: 0;
  }
</style>
