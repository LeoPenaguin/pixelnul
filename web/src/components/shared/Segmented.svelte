<!-- Segmented control for a single choice that is never empty: native radios, so the browser does the rest
     (one tab stop, on the checked option; arrows change it; a click on the checked one changes nothing).
     Each option has a small second line (`sub`), part of its accessible name. -->
<script lang="ts">
  type Props = {
    label: string // id of the element naming the group
    options: { value: number; text: string; sub: string }[]
    value: number
    onchange: (value: number) => void
  }
  const { label, options, value, onchange }: Props = $props()

  const name = $props.id()
</script>

<div class="wrap">
  <div class="segmented" role="radiogroup" aria-labelledby={label} style:--n={options.length}>
    {#each options as o (o.value)}
      <label>
        <input
          type="radio"
          {name}
          checked={o.value === value}
          onchange={() => {
            onchange(o.value)
          }}
        />
        <span class="text">{o.text}</span>
        <span class="sub">{o.sub}</span>
      </label>
    {/each}
  </div>
</div>

<style>
  /* One ink frame, the options in a grid, the chosen one in yellow; red stays for keyboard focus. The lines between
     options are the frame's ink showing through the gaps, so they follow the grid when it wraps. */
  .wrap {
    container-type: inline-size;
  }
  .segmented {
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    gap: var(--stroke);
    overflow: hidden;
    background: var(--ink);
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
  }
  /* Phones: two per row rather than squeezed. */
  @container (width < 460px) {
    .segmented {
      grid-template-columns: repeat(2, 1fr);
    }
  }
  label {
    position: relative;
    display: flex;
    background: var(--paper);
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 32px;
    padding: 6px 8px;
    font-size: var(--text-sm);
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 150ms;
  }
  @media (prefers-reduced-motion: reduce) {
    label {
      transition: none;
    }
  }
  label:hover {
    background: color-mix(in oklch, var(--highlight), var(--paper) 50%);
  }
  label:active {
    background: color-mix(in oklch, var(--highlight), var(--ink) 15%);
  }
  label:has(:checked) {
    background: var(--highlight);
    font-weight: var(--font-weight-bold);
  }
  label:has(:focus-visible) {
    z-index: 1;
    outline: 3px solid var(--ring);
    outline-offset: -3px;
  }
  .text {
    font-size: var(--text-lg);
    font-weight: var(--font-weight-bold);
  }
  .sub {
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);
    color: var(--muted-foreground);
    font-variant-numeric: tabular-nums;
  }
  /* The radio itself is invisible but covers its segment: clicks, focus, arrows and screen readers go through it. */
  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
</style>
