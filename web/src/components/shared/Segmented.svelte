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

<div class="segmented" role="radiogroup" aria-labelledby={label}>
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

<style>
  /* One ink frame, the options side by side, the chosen one in yellow; red stays for keyboard focus. */
  .segmented {
    display: flex;
    width: 100%;
    overflow: hidden;
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
  }
  label {
    position: relative;
    flex: 1;
    display: inline-flex;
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
  label + label {
    border-left: var(--stroke) solid var(--ink);
  }
  label:hover {
    background: color-mix(in oklch, var(--highlight), var(--paper) 50%);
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
