<script lang="ts">
  import { Tabs as TabsPrimitive } from 'bits-ui'
  import { cn } from '$lib/utils.js'

  let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.ListProps = $props()
</script>

<!-- One look only: tabs standing on an ink line, like folder dividers. -->
<TabsPrimitive.List
  bind:ref
  data-slot="tabs-list"
  class={cn(
    '-mx-(--pad-x) mb-3.5 flex flex-wrap gap-1 border-b-(length:--stroke) border-foreground px-(--pad-x)',
    className,
  )}
  {...restProps}
/>
