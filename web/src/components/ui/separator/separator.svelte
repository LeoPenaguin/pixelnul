<script lang="ts">
  import { Separator as SeparatorPrimitive } from 'bits-ui'
  import { cn } from '$lib/utils.js'

  let {
    ref = $bindable(null),
    class: className,
    'data-slot': dataSlot = 'separator',
    ...restProps
  }: SeparatorPrimitive.RootProps = $props()
</script>

<SeparatorPrimitive.Root
  bind:ref
  data-slot={dataSlot}
  class={cn(
    // A border, not a filled box: the browser rounds it to device pixels like the panel's own border, so both look
    // the same at any zoom.
    'shrink-0 border-foreground data-horizontal:h-0 data-horizontal:w-full data-horizontal:border-t-(length:--stroke) data-vertical:w-0 data-vertical:self-stretch data-vertical:border-l-(length:--stroke)',
    className,
  )}
  {...restProps}
/>
