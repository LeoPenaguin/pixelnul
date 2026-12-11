<!-- A single choice among options that each need a word of explanation: native radios, one per line, the
     explanation in grey beside the label (part of its accessible name). The browser does the keyboard. -->
<script lang="ts" generics="T extends string | number">
  type Props = {
    label: string // id of the element naming the group
    options: { value: T; text: string; sub: string }[]
    value: T
    onchange: (value: T) => void
  }
  const { label, options, value, onchange }: Props = $props()

  const name = $props.id()
</script>

<div class="flex flex-col gap-1" role="radiogroup" aria-labelledby={label}>
  {#each options as option (option.value)}
    <label class="flex cursor-pointer items-baseline gap-2">
      <input
        type="radio"
        {name}
        checked={option.value === value}
        onchange={() => {
          onchange(option.value)
        }}
      />
      <span class="font-medium">{option.text}</span>
      <span class="hint text-sm">{option.sub}</span>
    </label>
  {/each}
</div>

<style>
  /* The house radio: a round of ink as thick as the panels' border; checked, yellow with an ink dot, like the chosen
     option elsewhere. */
  input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    appearance: none;
    background: var(--paper);
    border: var(--stroke) solid var(--ink);
    border-radius: 50%;
    cursor: pointer;
    translate: 0 4px; /* on the text's baseline */
  }
  input:hover {
    background: color-mix(in oklch, var(--highlight), var(--paper) 50%);
  }
  input:checked {
    background: radial-gradient(var(--ink) 0 3px, var(--highlight) 3.5px);
  }
  input:focus-visible {
    outline: var(--stroke) solid var(--ring);
    outline-offset: 2px;
  }
  /* High contrast: the system draws its own radio, which it knows how to show. */
  @media (forced-colors: active) {
    input {
      appearance: auto;
    }
  }
</style>
