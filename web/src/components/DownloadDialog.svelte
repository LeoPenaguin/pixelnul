<!-- Downloads a PNG of the whole board (lossless: pixel art stays sharp), in the chosen size. -->
<script lang="ts">
  import { IMAGE_SCALES } from '../lib/download'
  import Modal from './shared/Modal.svelte'
  import { Button } from './ui/button'
  import Segmented from './shared/Segmented.svelte'

  type Props = { width: number; height: number; ondownload: (scale: number) => Promise<void> }
  const { width, height, ondownload }: Props = $props()

  const id = $props.id()
  let modal: { open: () => void }
  let scale = $state(1)
  let status = $state<'idle' | 'busy' | 'failed'>('idle')

  export function open() {
    status = 'idle'
    modal.open()
  }

  async function download() {
    status = 'busy'
    try {
      await ondownload(scale)
      status = 'idle'
    } catch {
      status = 'failed'
    }
  }
</script>

<Modal bind:this={modal} title="Télécharger l'image">
  <p>Toute la toile, telle qu'elle est en ce moment, en PNG.</p>
  <div class="mb-3.5">
    <p id={`${id}-size`} class="mb-2">Taille</p>
    <Segmented
      label={`${id}-size`}
      options={IMAGE_SCALES.map((s) => ({ value: s, text: `×${String(s)}` }))}
      value={scale}
      onchange={(s: number) => {
        scale = s
      }}
    />
    <p class="hint mt-2 mb-0">
      {`${String(width * scale)} × ${String(height * scale)} pixels : chaque pixel de la toile devient un carré de ${String(scale)} × ${String(scale)}.`}
    </p>
  </div>
  <div class="mt-1 flex items-center gap-3">
    <!-- Announced: preparing the image can take a moment, and it can fail. -->
    <span class="hint flex-1" role="status">
      {#if status === 'busy'}Préparation de l'image…{:else if status === 'failed'}Échec du téléchargement, réessaie dans
        un instant.{/if}
    </span>
    <Button onclick={download} disabled={status === 'busy'}>Télécharger</Button>
  </div>
</Modal>
