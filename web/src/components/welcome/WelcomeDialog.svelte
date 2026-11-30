<!-- Welcome, after the first pseudo is chosen (or replayed from "À propos"): the cat, one line on how to paint, and
     where the shortcuts are. -->
<script lang="ts">
  import Modal from '../shared/Modal.svelte'
  import { Button } from '../ui/button'
  import { Kbd } from '../ui/kbd'

  let modal: { open: () => void; close: () => void }
  let pseudo = $state('')

  /** name: the pseudo to greet, '' when signed out. */
  export function open(name: string) {
    pseudo = name
    modal.open()
  }
</script>

<Modal bind:this={modal} title={pseudo ? `Salut ${pseudo} !` : 'Bienvenue !'}>
  {#snippet aside()}
    <!-- The house cat; its eyes (pixels 2, 4 and 7, 4 of favicon.svg) blink now and then, drawn over it. -->
    <span class="cat">
      <img src="/favicon.svg" alt="" width="64" height="64" />
      <svg viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">
        <path class="eyes" d="M2 4h1v1h-1zM7 4h1v1h-1z" />
      </svg>
    </span>
  {/snippet}
  <p class="m-0">Choisis une couleur, <strong>clique sur la toile</strong>.</p>
  <div class="mt-4 flex items-center justify-between gap-3">
    <span class="text-xs text-muted-foreground"><Kbd class="cap">?</Kbd> pour les raccourcis</span>
    <Button variant="primary" onclick={() => modal.close()}>Go !</Button>
  </div>
</Modal>

<style>
  .cat {
    position: relative;
    display: block;
    width: 64px;
    height: 64px;
  }
  img,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  /* The eyes' fur colour for a blink, every 4 s. */
  .eyes {
    fill: transparent;
    animation: blink 4s infinite;
  }
  @keyframes blink {
    0%,
    92%,
    100% {
      fill: transparent;
    }
    94%,
    97% {
      fill: #a0703f;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .eyes {
      animation: none;
    }
  }
  p {
    font-size: 14px;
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
