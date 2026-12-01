<!-- Tooltip on a control: `children` gets the trigger props to spread on it. Shortcut, if any, in brackets: « Grille (G) ».
     Not inside a modal <dialog>: the tooltip is portalled to <body>, under the top layer (use `title` there). -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import * as Tooltip from '../ui/tooltip'

  type Props = {
    label: string
    side?: 'top' | 'right' | 'bottom' | 'left'
    children: Snippet<[Record<string, unknown>]>
  }
  const { label, side = 'top', children }: Props = $props()
</script>

<!-- ponytail: one provider per tooltip, so neighbours do not skip the delay; one in App if that matters. -->
<Tooltip.Provider delayDuration={300}>
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props }: { props: Record<string, unknown> })}{@render children(props)}{/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content {side} sideOffset={8}>{label}</Tooltip.Content>
  </Tooltip.Root>
</Tooltip.Provider>
