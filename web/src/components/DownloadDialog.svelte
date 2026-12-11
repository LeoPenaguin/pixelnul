<!-- Downloads a PNG of the whole board (lossless: pixel art stays sharp), in the chosen size. -->
<script lang="ts">
  import Download from '~icons/mingcute/download-2-fill'
  import { IMAGE_SCALES, imageSize } from '../lib/download'
  import Modal from './shared/Modal.svelte'
  import PixelCat from './shared/PixelCat.svelte'
  import RadioList from './shared/RadioList.svelte'
  import { Button } from './ui/button'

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
  <p>La toile actuelle, en PNG.</p>
  <p id={`${id}-size`} class="mb-2">Taille</p>
  <RadioList
    label={`${id}-size`}
    options={IMAGE_SCALES.map((option) => ({
      value: option,
      text: `×${String(option)}`,
      sub: imageSize(width, height, option),
    }))}
    value={scale}
    onchange={(picked: number) => {
      scale = picked
    }}
  />
  <Button class="mt-4 w-full" onclick={download} disabled={status === 'busy'}>
    <Download aria-hidden="true" />{`Télécharger · ${imageSize(width, height, scale)}`}
  </Button>
  {#if status === 'failed'}<div class="mx-auto mt-6 w-fit"><PixelCat mood="lost" size={40} /></div>{/if}
  <!-- Announced: preparing the image can take a moment, and it can fail. Empty, it takes no room. -->
  <p class="hint mb-0 text-center" class:mt-2={status !== 'idle'} role="status">
    {#if status === 'busy'}Préparation de l'image…{:else if status === 'failed'}Échec du téléchargement, réessaie dans
      un instant.{/if}
  </p>
</Modal>
