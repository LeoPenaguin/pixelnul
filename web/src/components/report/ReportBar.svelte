<!-- Report, first step: the next click (or Enter) on the board picks the drawing to report. -->
<script lang="ts">
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'

  type Props = { oncancel: () => void }
  const { oncancel }: Props = $props()
</script>

<TopBar label="Signaler" text="Clique sur le dessin à signaler.">
  <Button onclick={oncancel}>Annuler</Button>
</TopBar>
