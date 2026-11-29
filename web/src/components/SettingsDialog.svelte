<!-- Accessibility settings (the grid is toggled from the bottom-right controls). -->
<script lang="ts">
  import { UI_SCALES, type Settings } from '../lib/settings'
  import Modal from './shared/Modal.svelte'
  import Segmented from './shared/Segmented.svelte'

  type Props = { settings: Settings }
  let { settings = $bindable() }: Props = $props()

  const id = $props.id()
  let modal: { open: () => void }

  export function open() {
    modal.open()
  }
</script>

<Modal bind:this={modal} title="Accessibilité">
  <p id={`${id}-scale`} class="mb-2">Taille de l'interface</p>
  <Segmented
    label={`${id}-scale`}
    options={UI_SCALES.map((s) => ({ value: s, text: `${String(s * 100)} %` }))}
    value={settings.scale}
    onchange={(s: number) => {
      settings.scale = s
    }}
  />
</Modal>
