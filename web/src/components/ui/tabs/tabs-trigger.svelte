<script lang="ts">
  import { Tabs as TabsPrimitive } from 'bits-ui'
  import { cn } from '$lib/utils.js'

  let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.TriggerProps = $props()
</script>

<!-- The current tab opens onto its panel: framed in ink, its bottom edge in the panel's colour hides the line. -->
<TabsPrimitive.Trigger
  bind:ref
  data-slot="tabs-trigger"
  class={cn(
    '-mb-(--stroke) cursor-pointer rounded-t-md border-(length:--stroke) border-transparent px-2.5 py-1 text-sm disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border-foreground data-[state=active]:border-b-background data-[state=active]:bg-background data-[state=active]:font-bold',
    className,
  )}
  {...restProps}
/>
