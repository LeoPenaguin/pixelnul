<!-- Keyboard shortcuts, by group (the list lives in lib/keyboard.ts). -->
<script lang="ts">
  import type { Component } from 'svelte'
  import Plus from '~icons/mingcute/add-fill'
  import ArrowDown from '~icons/mingcute/arrow-down-fill'
  import ArrowLeft from '~icons/mingcute/arrow-left-fill'
  import ArrowRight from '~icons/mingcute/arrow-right-fill'
  import ArrowUp from '~icons/mingcute/arrow-up-fill'
  import Minus from '~icons/mingcute/minimize-fill'
  import { SHORTCUTS, type HelpKey } from '../lib/keyboard'
  import KeyCap, { type Key } from './shared/KeyCap.svelte'
  import Modal from './shared/Modal.svelte'
  import { Kbd } from './ui/kbd'

  let modal: { open: () => void }

  export function open() {
    modal.open()
  }

  // Symbol keys use library icons, named for screen readers; the others stay text.
  const ICONS: Partial<Record<string, { icon: Component; name: string }>> = {
    left: { icon: ArrowLeft, name: 'flèche gauche' },
    up: { icon: ArrowUp, name: 'flèche haut' },
    right: { icon: ArrowRight, name: 'flèche droite' },
    down: { icon: ArrowDown, name: 'flèche bas' },
    plus: { icon: Plus, name: 'plus' },
    minus: { icon: Minus, name: 'moins' },
  }
  const key = (k: HelpKey): Key => ICONS[k] ?? k
</script>

<Modal bind:this={modal} title="Raccourcis clavier" wide>
  <!-- Two columns that each run on their own (groups 1 and 3 on the left, 2 and 4 on the right), so a short group
       leaves no hole beside a long one. -->
  <div class="groups">
    {#each [0, 1] as col (col)}
      <div class="col">
        {#each SHORTCUTS.filter((_, i) => i % 2 === col) as group (group.title)}
          <section>
            <h3>{group.title}</h3>
            <dl>
              {#each group.items as { keys, joiner, label } (label)}
                <!-- One element per row (valid in a <dl>): keys and label stay on one line. -->
                <div class="row">
                  <dt>
                    {#each keys as k, i (i)}{#if i}{joiner}{/if}<Kbd class="cap">
                        <KeyCap key={key(k)} />
                      </Kbd>{/each}
                  </dt>
                  <dd>{label}</dd>
                </div>
              {/each}
            </dl>
          </section>
        {/each}
      </div>
    {/each}
  </div>
</Modal>

<style>
  /* Two columns as wide as their content, so each label stays next to its keys; one on a phone. Section titles are
     the dialogs' own (Modal). */
  .groups {
    display: grid;
    grid-template-columns: max-content max-content;
    justify-content: space-between;
    column-gap: 32px;
  }
  /* The first group of each column sits right under the dialog title. */
  .col > section:first-child :global(h3) {
    margin-top: 0;
  }
  /* Stacked: the right column's first title gets its space back. */
  @media (max-width: 759px) {
    .groups {
      grid-template-columns: 1fr;
    }
    .col + .col > section:first-child :global(h3) {
      margin-top: 22px;
    }
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 12px;
    margin: 0;
  }
  /* Each row shares the list's columns, so keys and labels stay aligned. */
  .row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    padding: 3px 0;
  }
  dt {
    white-space: nowrap;
  }
  dd {
    margin: 0;
    font-weight: var(--font-weight-normal);
  }
</style>
