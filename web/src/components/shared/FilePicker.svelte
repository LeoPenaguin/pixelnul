<!-- Picks a file: a button in the buttons' look, then the file's name once one is picked. The native control (in the browser's language,
     unlike everything else) stays hidden, out of the tab order: the button opens it. -->
<script lang="ts">
  import { Button } from '../ui/button'

  type Props = { onpick: (file: File) => void }
  const { onpick }: Props = $props()
  const label = 'Choisir une image'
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
    onchange={(e) => {
      const file = e.currentTarget.files?.[0]
      picked = file?.name ?? ''
      if (file) onpick(file)
    }}
  />
  <Button onclick={() => input.click()}>{label}</Button>
  {#if picked}<span class="text-sm text-muted-foreground">{picked}</span>{/if}
</div>
