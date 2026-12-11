<!-- Bottom toolbar, for painting only: the current colour (opens the palette above), the quota, then the template, its
     eye and the pipette (follow the template's colours). -->
<script lang="ts">
  import { tick } from 'svelte'
  import Picker from '~icons/mingcute/color-picker-fill'
  import Eye from '~icons/mingcute/eye-2-fill'
  import EyeOff from '~icons/mingcute/eye-close-fill'
  import Layers from '~icons/mingcute/layers-2-fill'
  import { colorName } from '../../lib/colors'
  import type { QuotaRules, QuotaSnapshot } from '../../lib/quota'
  import Palette from './Palette.svelte'
  import Quota from './Quota.svelte'
  import Swatch from './Swatch.svelte'
  import Tip from '../shared/Tip.svelte'
  import { Button } from '../ui/button'
  import { Separator } from '../ui/separator'

  type Props = {
    rows: string[][]
    color: number
    open: boolean // palette is open
    quota: QuotaRules | null // null: no limit
    snapshot: QuotaSnapshot | null // null: the server has not told the count yet
    now: number
    template?: boolean // the template bar is open: the button is pressed
    ontemplate: () => void
    hidden?: boolean // the template is hidden: the eye is pressed
    onhide?: () => void // none: no eye (no template); greyed while the bar is open, since editing shows it
    follow?: boolean // clicks over the template paint its colours: the pipette is pressed
    onfollow?: () => void // none: no pipette (no template)
  }
  let {
    rows,
    color = $bindable(),
    open = $bindable(),
    quota,
    snapshot,
    now,
    template = false,
    ontemplate,
    hidden = false,
    onhide,
    follow = false,
    onfollow,
  }: Props = $props()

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
    <Tip label="Couleurs (C)">
      {#snippet children(props)}
        <Button
          {...props}
          variant="ghost"
          size="lg"
          bind:ref={button}
          class="tool h-10 gap-2 px-2"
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
      {/snippet}
    </Tip>
    {#if quota}
      <Separator orientation="vertical" />
      <Quota rules={quota} {snapshot} {now} />
    {/if}
    <Separator orientation="vertical" />
    <Tip label="Modèle : une image à reproduire, visible pour toi seulement">
      {#snippet children(props)}
        <Button
          {...props}
          variant="ghost"
          size="icon-lg"
          aria-label="Modèle"
          aria-pressed={template}
          onclick={ontemplate}
        >
          <Layers class="size-5.5" aria-hidden="true" />
        </Button>
      {/snippet}
    </Tip>
    {#if onhide}
      <Tip label={hidden ? 'Afficher le modèle (M)' : 'Masquer le modèle (M)'}>
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon-lg"
            aria-label="Masquer le modèle"
            aria-keyshortcuts="M"
            aria-pressed={hidden}
            disabled={template}
            onclick={onhide}
          >
            {#if hidden}<EyeOff class="size-5.5" aria-hidden="true" />{:else}<Eye
                class="size-5.5"
                aria-hidden="true"
              />{/if}
          </Button>
        {/snippet}
      </Tip>
    {/if}
    {#if onfollow}
      <Tip label="Suivre le modèle : un clic pose la couleur du modèle">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon-lg"
            aria-label="Suivre le modèle"
            aria-pressed={follow}
            disabled={template || hidden}
            onclick={onfollow}
          >
            <Picker class="size-5.5" aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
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
