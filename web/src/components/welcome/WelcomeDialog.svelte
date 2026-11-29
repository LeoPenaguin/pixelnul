<!-- Welcome, after the first pseudo is chosen (or replayed from "À propos"): what can be done here, in a few
     points, each illustrated by its controls: real buttons, inert, a picture only. -->
<script lang="ts">
  import Plus from '~icons/mingcute/add-fill'
  import Bug from '~icons/mingcute/bug-fill'
  import Flag from '~icons/mingcute/flag-1-fill'
  import Grid from '~icons/mingcute/grid-3x3-fill'
  import Layers from '~icons/mingcute/layers-2-fill'
  import Swatch from '../paint/Swatch.svelte'
  import Modal from '../shared/Modal.svelte'
  import { Button } from '../ui/button'

  // report: reports are on.
  type Props = { report: boolean }
  const { report }: Props = $props()

  let modal: { open: () => void; close: () => void }
  let pseudo = $state('')

  /** name: the pseudo to greet, '' when signed out. */
  export function open(name: string) {
    pseudo = name
    modal.open()
  }
</script>

<Modal bind:this={modal} title={pseudo ? `Salut ${pseudo} !` : 'Bienvenue !'}>
  <ul class="grid gap-4.5">
    <li>
      <span class="controls" inert aria-hidden="true">
        <Button size="lg"><Swatch color="var(--red)" class="size-4" />Rouge</Button>
      </span>
      <p><strong>Peins</strong> : choisis une couleur, clique sur la toile. Ton pixel apparaît chez tout le monde.</p>
    </li>
    <li>
      <span class="controls" inert aria-hidden="true">
        <Button size="icon-lg"><Plus class="size-5.5" /></Button>
        <Button size="icon-lg"><Grid class="size-5.5" /></Button>
        <Button size="icon-lg"><Layers class="size-5.5" /></Button>
      </span>
      <p><strong>Explore</strong> : zoome, affiche la grille, suis un modèle pour reproduire une image.</p>
    </li>
    {#if report}
      <li>
        <span class="controls" inert aria-hidden="true">
          <Button size="icon-lg"><Flag class="size-5.5" /></Button>
          <Button size="icon-lg"><Bug class="size-5.5" /></Button>
        </span>
        <p><strong>Un souci ?</strong> Signale un dessin ou un bug, on s'en occupe.</p>
      </li>
    {/if}
  </ul>
  <div class="mt-5 flex items-end justify-between">
    <img class="cat" src="/favicon.svg" alt="" width="40" height="40" />
    <Button variant="primary" onclick={() => modal.close()}>Go !</Button>
  </div>
</Modal>

<style>
  li {
    display: flex;
    gap: 14px;
    align-items: start;
  }
  .controls {
    pointer-events: none; /* no hover look either */
    display: flex;
    gap: 6px;
    flex: none;
  }
  p {
    font-size: 14px;
    line-height: 1.5;
  }
  .cat {
    image-rendering: pixelated;
  }
  /* Key words under the lime highlighter, like the keys. */
  strong {
    padding: 0 3px;
    border-radius: 3px;
    background: var(--highlight);
    font-weight: var(--font-weight-bold);
  }
</style>
