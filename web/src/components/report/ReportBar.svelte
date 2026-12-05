<!-- Report, first step: the next click (or Enter) on the board picks the drawing to report. -->
<script lang="ts">
  import TopBar from '../shared/TopBar.svelte'

  type Props = { oncancel: () => void }
  const { oncancel }: Props = $props()
</script>

<TopBar label="Signaler un dessin" text="Cliquer sur le dessin à signaler." onclose={oncancel} />
