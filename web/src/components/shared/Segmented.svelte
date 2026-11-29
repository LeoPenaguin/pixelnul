<!-- Segmented control for a single choice that is never empty: native radios, so the browser does the rest
     (one tab stop, on the checked option; arrows change it; a click on the checked one changes nothing). -->
<script lang="ts">
  type Props = {
    label: string // id of the element naming the group
    options: { value: number; text: string }[]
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
      <span>{o.text}</span>
    </label>
  {/each}
</div>

<style>
  /* One ink frame, the options side by side, the chosen one in the accent colour. */
  .segmented {
    display: flex;
    width: 100%;
    overflow: hidden;
    border: 2px solid var(--ink);
    border-radius: var(--radius);
  }
  label {
    position: relative;
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 32px;
    padding: 0 8px;
    font-size: var(--text-sm);
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 150ms;
  }
  label + label {
    border-left: 2px solid var(--ink);
  }
  label:hover {
    background: var(--secondary);
  }
  label:has(:checked) {
    background: var(--accent);
    font-weight: var(--font-weight-bold);
  }
  label:has(:focus-visible) {
    z-index: 1;
    outline: 3px solid var(--ring);
    outline-offset: -3px;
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
