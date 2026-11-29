<!-- Round close cross straddling the top-right corner of its panel (which must be positioned). -->
<script lang="ts">
  import XIcon from '~icons/mingcute/close-fill'
  import { Button } from '../ui/button'

  // Rest props: bits-ui's Dialog.Close hands its own (onclick, aria…) through them.
  const props: Record<string, unknown> = $props()
</script>

<!-- `close-x`: a hook for the welcome scene, which hides it. Pressed, the button sinks onto its shadow. -->
<Button
  variant="ghost"
  size="icon"
  class="close-x absolute -top-3.5 -right-3.5 z-1 rounded-full border-3 border-foreground bg-background shadow-[2px_2px_0_var(--ink)] active:translate-0.5 active:shadow-none motion-reduce:active:translate-none"
  title="Fermer (Échap)"
  {...props}
>
  <XIcon class="size-4" aria-hidden="true" />
  <span class="sr-only">Fermer</span>
</Button>
