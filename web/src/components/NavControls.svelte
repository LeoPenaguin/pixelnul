<!-- Bottom-right controls: zoom, recenter, download, report a drawing or a bug (sign-in on), grid, accessibility settings, keyboard help. -->
<script lang="ts">
  import type { Component } from 'svelte'
  import Plus from '~icons/mingcute/add-fill'
  import Bug from '~icons/mingcute/bug-fill'
  import Download from '~icons/mingcute/download-2-fill'
  import Grid from '~icons/mingcute/grid-3x3-fill'
  import Flag from '~icons/mingcute/flag-1-fill'
  import Keyboard from '~icons/mingcute/keyboard-fill'
  import Minus from '~icons/mingcute/minimize-fill'
  import Gear from '~icons/mingcute/settings-1-fill'
  import KeyCap, { type Key } from './shared/KeyCap.svelte'
  import { Button } from './ui/button'
  import { Kbd } from './ui/kbd'
  import { Separator } from './ui/separator'
  import * as Tooltip from './ui/tooltip'

  type Props = {
    onzoomin: () => void
    onzoomout: () => void
    onrecenter: () => void
    grid: boolean // grid shown: the button is pressed
    ongrid: () => void
    ondownload: () => void
    onsettings: () => void
    onhelp: () => void
    onreport?: () => void // none: reports are off (no sign-in, so no moderator to read them)
    aiming?: boolean // picking the drawing to report: the flag is pressed
    onbug?: () => void // likewise
  }
  const {
    onzoomin,
    onzoomout,
    onrecenter,
    grid,
    ongrid,
    ondownload,
    onsettings,
    onhelp,
    onreport,
    onbug,
    aiming = false,
  }: Props = $props()
</script>

<!-- `key` (shown) and `keys` (aria-keyshortcuts): empty when the button has no shortcut. `pressed`: a toggle's state. -->
{#snippet tool(
  label: string,
  key: Key,
  keys: string,
  onclick: () => void,
  Icon: Component | string,
  dialog = false,
  pressed?: boolean,
)}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon-lg"
          aria-label={label}
          aria-keyshortcuts={keys || undefined}
          aria-haspopup={dialog ? 'dialog' : undefined}
          aria-pressed={pressed}
          {onclick}
        >
          <!-- A text face ("0,0"): clearer than any icon for "back to the origin". -->
          {#if typeof Icon === 'string'}
            <span class="font-bold tracking-tight" aria-hidden="true">{Icon}</span>
          {:else}
            <!-- size-* class: the shadcn button shrinks unsized icons to 16 px --><Icon
              class="size-5.5"
              aria-hidden="true"
            />
          {/if}
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content side="left" sideOffset={8}
      ><span>{label}</span>{#if key}<Kbd><KeyCap {key} size={12} /></Kbd>{/if}</Tooltip.Content
    >
  </Tooltip.Root>
{/snippet}

<!-- ponytail: provider local to the only tooltip user; move it to App when other panels get tooltips. -->
<Tooltip.Provider delayDuration={300}>
  <div class="panel controls" role="group" aria-label="Navigation">
    {@render tool('Zoomer', { icon: Plus, name: 'plus' }, '+', onzoomin, Plus)}
    {@render tool('Dézoomer', { icon: Minus, name: 'moins' }, '-', onzoomout, Minus)}
    <Separator />
    {@render tool('Recentrer sur 0, 0', '0', '0', onrecenter, '0,0')}
    <Separator />
    {@render tool("Télécharger l'image", '', '', ondownload, Download, true)}
    {#if onreport}{@render tool('Signaler un dessin', '', '', onreport, Flag, false, aiming)}{/if}
    {#if onbug}{@render tool('Signaler un bug', '', '', onbug, Bug, true)}{/if}
    {@render tool('Grille', 'G', 'G', ongrid, Grid, false, grid)}
    {@render tool('Accessibilité', '', '', onsettings, Gear, true)}
    <!-- No keyboard on small touch screens: the shortcut list is useless there. -->
    <Separator class="pointer-coarse:max-sm:hidden" />
    <span class="contents pointer-coarse:max-sm:hidden"
      >{@render tool('Raccourcis clavier', '?', 'Shift+?', onhelp, Keyboard, true)}</span
    >
  </div>
</Tooltip.Provider>

<style>
  .controls {
    right: 12px;
    bottom: 16px;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  /* Phones: above the toolbar, which takes the width. Zoomed with the panel, so it scales with the toolbar. */
  @media (max-width: 480px) {
    .controls {
      bottom: 76px;
    }
  }
</style>
