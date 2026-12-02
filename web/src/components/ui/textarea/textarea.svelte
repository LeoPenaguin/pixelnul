<script lang="ts">
  import { cn, type WithElementRef, type WithoutChildren } from '$lib/utils.js'
  import type { HTMLTextareaAttributes } from 'svelte/elements'

  // Same look as the Input. Fixed rows, resized by hand: no `field-sizing`. `value` typed, not `any`.
  type Props = WithoutChildren<WithElementRef<Omit<HTMLTextareaAttributes, 'value'>, HTMLTextAreaElement>> & {
    value?: string
  }

  let { ref = $bindable(null), value = $bindable(), class: className, ...restProps }: Props = $props()
</script>

<!-- text-base: under 16 px, iOS Safari zooms the whole page when the field takes focus. -->

<textarea
  bind:this={ref}
  data-slot="textarea"
  class={cn(
    'block w-full min-w-0 resize-y rounded-md border-2 border-foreground bg-secondary px-2 py-1.5 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
    className,
  )}
  bind:value
  {...restProps}></textarea>
