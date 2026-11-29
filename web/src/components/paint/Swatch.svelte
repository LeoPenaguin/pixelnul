<!-- A colour sample: a square in an ink frame, outlined so white and pale colours show on the white panels.
     Its size comes from the class (default 14 px). -->
<script lang="ts">
  import { cn } from '$lib/utils'

  type Props = { color: string; class?: string }
  const { color, class: className }: Props = $props()
</script>

<i class={cn('block size-3.5 shrink-0 rounded-[3px] border-2 border-foreground', className)} style:background={color}
></i>
