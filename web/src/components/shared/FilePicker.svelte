<!-- Picks a file: a button in the buttons' look, then the file's name once one is picked. The native control (in the browser's language,
     unlike everything else) stays hidden, out of the tab order: the button opens it. -->
<script lang="ts">
  import Pic from '~icons/mingcute/pic-fill'
  import { Button } from '../ui/button'

  type Props = { onpick: (file: File) => void }
  const { onpick }: Props = $props()
  const label = 'Choisir un modèle'
  let input: HTMLInputElement
  let picked = $state('')
</script>

<div class="flex flex-wrap items-center gap-2">
  <input
    bind:this={input}
    class="sr-only"
    type="file"
    tabindex="-1"
    aria-label={label}
    accept="image/*"
    onchange={(event) => {
      const file = event.currentTarget.files?.[0]
      picked = file?.name ?? ''
      if (file) onpick(file)
    }}
  />
  <Button onclick={() => input.click()}><Pic aria-hidden="true" />{label}</Button>
  {#if picked}<span class="text-sm text-muted-foreground">{picked}</span>{/if}
</div>
