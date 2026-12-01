<!-- Welcome, after the first pseudo is chosen (or replayed from "À propos"): the cat, one line on how to paint, and
     where the shortcuts are. -->
<script lang="ts">
  import Modal from '../shared/Modal.svelte'
  import PixelCat from '../shared/PixelCat.svelte'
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
    <PixelCat />
  {/snippet}
  <p class="m-0">Choisis une couleur, <strong>clique sur la toile</strong>.</p>
  <div class="mt-4 flex items-center justify-between gap-3">
    <span class="text-xs text-muted-foreground"><Kbd class="cap">?</Kbd> pour les raccourcis</span>
    <Button variant="primary" onclick={() => modal.close()}>C'est parti !</Button>
  </div>
</Modal>

<style>
  /* Key words under the yellow highlighter, like the keys. */
  strong {
    padding: 0 3px;
    border-radius: 3px;
    background: var(--highlight);
    font-weight: var(--font-weight-bold);
  }
</style>
