<!-- Bottom toolbar, for painting only: the current colour (opens the palette above), then the quota. -->
<script lang="ts">
  import { tick } from 'svelte'
  import { colorName } from '../../lib/colors'
  import type { QuotaRules, QuotaSnapshot } from '../../lib/quota'
  import Palette from './Palette.svelte'
  import Quota from './Quota.svelte'
  import Swatch from './Swatch.svelte'
  import { Button } from '../ui/button'
  import { Separator } from '../ui/separator'

  type Props = {
    rows: string[][]
    color: number
    open: boolean // palette is open
    quota: QuotaRules | null // null: no limit
    snapshot: QuotaSnapshot
    now: number
  }
  let { rows, color = $bindable(), open = $bindable(), quota, snapshot, now }: Props = $props()

  let button = $state<HTMLElement | null>(null)
  let palette = $state<{ focus: () => void }>()
  const hex = $derived(rows.flat()[color])

  /** Opens the palette (focus on the selected colour) or closes it. */
  export async function toggle() {
    if (open) {
      close()
      return
    }
    open = true
    await tick()
    palette?.focus()
  }

  /** Closes the palette; if focus was inside, hands it back to the button so it is not lost. */
  export function close() {
    const inside = document.activeElement?.closest('#palette-panel')
    open = false
    if (inside) button?.focus()
  }
</script>

<div class="dock">
  {#if open}
    <Palette bind:this={palette} {rows} bind:color onpick={close} onclose={close} />
  {/if}

  <div class="panel toolbar" role="group" aria-label="Outils">
    <Button
      variant="ghost"
      size="lg"
      bind:ref={button}
      class="tool h-10 gap-2 px-2"
      title="Couleurs (C)"
      aria-label={`Couleurs, couleur actuelle : ${colorName(hex)}`}
      aria-keyshortcuts="C"
      aria-expanded={open}
      aria-controls="palette-panel"
      onclick={toggle}
    >
      <!-- The current colour is the main state while painting: a large swatch, no extra icon. -->
      <Swatch color={hex} class="size-6.5 rounded-md" />
      <!-- Written out, so the colour never depends on sight of the swatch alone. -->
      <span aria-hidden="true">{colorName(hex)}</span>
    </Button>
    {#if quota}
      <Separator orientation="vertical" />
      <Quota rules={quota} {snapshot} {now} />
    {/if}
  </div>
</div>

<style>
  .dock {
    position: fixed;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .toolbar {
    position: static;
    padding: 4px;
    display: flex;
    align-items: center;
    gap: 4px;
  }
</style>
