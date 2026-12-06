<!-- Colour palette: a radio group, one row of shades per line. Arrow keys change the colour
     (selection follows focus). -->
<script lang="ts">
  import { colorName } from '../../lib/colors'
  import { paletteMove } from '../../lib/keyboard'
  import CloseButton from '../shared/CloseButton.svelte'
  import Swatch from './Swatch.svelte'
  import { Button } from '../ui/button'

  // onpick: a colour was clicked (the arrow keys only change it, the palette stays open to keep browsing).
  type Props = { rows: string[][]; color: number; onpick: () => void; onclose: () => void }
  let { rows, color = $bindable(), onpick, onclose }: Props = $props()

  let group: HTMLElement
  const swatch = (i: number) => group.querySelectorAll<HTMLElement>('[role=radio]')[i]
  const starts = $derived(rows.map((_, rowIndex) => rows.slice(0, rowIndex).flat().length))
  // Grid lines: a thin rule sets the neutrals (first row) and the earth tones (last row) apart from the hue ramps.
  const lines = $derived(
    rows.flatMap((_, rowIndex) =>
      rowIndex === 1 || (rowIndex > 1 && rowIndex === rows.length - 1) ? ['rule', rowIndex] : [rowIndex],
    ),
  )
  const template = $derived(lines.map((line) => (line === 'rule' ? '9px' : '26px')).join(' '))
  // The caption previews the hovered colour, and comes back to the selected one as soon as the pointer leaves it.
  let hovered = $state<number | null>(null)
  const shown = $derived(rows.flat()[hovered ?? color])

  /** Focuses the selected colour (on open). */
  export function focus() {
    swatch(color).focus()
  }

  function keydown(event: KeyboardEvent) {
    const next = paletteMove(event.key, color, rows)
    if (next === null) return
    event.preventDefault()
    color = next
    swatch(next).focus()
  }
</script>

<div class="panel popover" id="palette-panel">
  <div
    bind:this={group}
    class="swatches"
    style:grid-template-rows={template}
    role="radiogroup"
    aria-label="Couleur"
    tabindex="-1"
    onkeydown={keydown}
  >
    {#each lines as line, l (l)}
      {#if line === 'rule'}<i class="rule" style:grid-row={String(l + 1)}></i>{/if}
    {/each}
    {#each rows as row, r (r)}
      {#each row as hex, i (hex)}
        {@const index = starts[r] + i}
        <Button
          variant="ghost"
          class="size-6.5 rounded-md border-2 border-foreground p-0 hover:scale-110 active:scale-90 aria-checked:outline-3 aria-checked:outline-offset-1 aria-checked:outline-ring aria-checked:outline-solid motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
          style={`background: ${hex}; grid-row: ${String(lines.indexOf(r) + 1)}`}
          role="radio"
          aria-label={colorName(hex)}
          title={colorName(hex)}
          aria-checked={index === color}
          tabindex={index === color ? 0 : -1}
          onpointerenter={() => (hovered = index)}
          onpointerleave={() => (hovered = null)}
          onclick={() => {
            color = index
            onpick()
          }}
        ></Button>
      {/each}
    {/each}
  </div>
  <!-- The radios already carry the names for screen readers: this one is for the eyes. -->
  <p class="caption" aria-hidden="true">
    <Swatch color={shown} />{colorName(shown)}
  </p>
  <CloseButton onclick={onclose} />
</div>

<style>
  .popover {
    position: relative; /* anchors the close cross */
    padding: 10px;
  }
  .swatches {
    display: grid;
    grid-auto-columns: 26px;
    gap: 4px;
  }
  .rule {
    grid-column: 1 / -1;
    align-self: center;
    height: 2px;
    border-radius: 1px;
    background: var(--ink);
    opacity: 0.2;
  }
  .caption {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
    margin: 10px 0 0;
  }
</style>
