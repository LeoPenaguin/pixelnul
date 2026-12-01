<!-- The player's template: an image to paint by, over the board, seen by them only. Without one: pick an image. With
     one, being placed: it is moved and resized by hand on the board (or Enter and the size buttons), then laid
     (« Valider ») or put back as it was (« Annuler »: a new one goes away). -->
<script lang="ts">
  import Minus from '~icons/mingcute/minimize-fill'
  import Plus from '~icons/mingcute/add-fill'
  import Trash from '~icons/mingcute/delete-2-fill'
  import type { Template } from '../../lib/template'
  import FilePicker from '../shared/FilePicker.svelte'
  import Tip from '../shared/Tip.svelte'
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'

  type Props = {
    template: Template | null
    existing: boolean // laid before this edit, not just picked: it can be deleted
    onimport: (file: File) => Promise<string | null> // resolves to a refusal
    onresize: (width: number) => void
    oncancel: () => void
    onvalidate: () => void
    onremove: () => void
    onclose: () => void // without a template: closes the bar
  }
  const { template, existing, onimport, onresize, oncancel, onvalidate, onremove, onclose }: Props = $props()

  let status = $state('')

  async function choose(file: File) {
    status = (await onimport(file)) ?? ''
  }
</script>

{#if !template}
  <TopBar
    label="Modèle"
    text="Choisir une image à reproduire. Visible pour toi seulement."
    {status}
    mode={false}
    {onclose}
  >
    <FilePicker onpick={(file: File) => void choose(file)} />
  </TopBar>
{:else}
  {@const w = template.picture.width}
  <!-- No cross: « Annuler » and « Valider » end it (Escape lays it too). -->
  <TopBar label="Modèle" text="Glisser pour déplacer, tirer un coin pour redimensionner.">
    <span class="sr-only">Au clavier : Entrée centre le modèle sur le curseur.</span>
    <div class="flex items-center rounded-md border-2 border-foreground" role="group" aria-label="Taille">
      <Tip label="Réduire" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Réduire"
            onclick={() => onresize(Math.max(1, Math.min(w - 1, Math.round(w / 1.1))))}
          >
            <Minus aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
      <span class="min-w-[8ch] text-center tabular-nums">{`${String(w)} × ${String(template.picture.height)}`}</span>
      <Tip label="Agrandir" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Agrandir"
            onclick={() => onresize(Math.max(w + 1, Math.round(w * 1.1)))}
          >
            <Plus aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
    </div>
    {#if existing}
      <Tip label="Supprimer" side="bottom">
        {#snippet children(props)}
          <Button {...props} variant="ghost" size="icon" aria-label="Supprimer" onclick={onremove}>
            <Trash aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
    {/if}
    <Button class="ml-auto" onclick={oncancel}>Annuler</Button>
    <Button variant="primary" onclick={onvalidate}>Valider</Button>
  </TopBar>
{/if}
