<!-- The player's template: an image to paint by, over the board, seen by them only. Without one: pick an image. With
     one: it is on the board from then on, every change applies at once. It is moved and resized by hand on the board
     (or the arrows, the size buttons, typed position, width or scale, to lay one shared by someone else), shared
     (« Partager » sends the image with them) or deleted; the cross, Escape or a click off it closes the bar. -->
<script lang="ts">
  import { tick } from 'svelte'
  import Minus from '~icons/mingcute/minimize-fill'
  import Plus from '~icons/mingcute/add-fill'
  import Share from '~icons/mingcute/send-plane-fill'
  import Trash from '~icons/mingcute/delete-2-fill'
  import type { Box } from '../../lib/engine/world'
  import type { Picture } from '../../lib/stamp'
  import { pngUrl, stepWidth, type Template } from '../../lib/template'
  import FilePicker from '../shared/FilePicker.svelte'
  import Tip from '../shared/Tip.svelte'
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'

  type Props = {
    template: (Template & { source: Picture }) | null // source: the image it was made from, the scale is against it
    dragged?: Box | null // the template while dragged on the board: the fields follow it
    onimport: (file: File) => Promise<string | null> // resolves to a refusal
    onresize: (width: number) => void
    onmove: (x: number, y: number) => void // top-left pixel
    onshare: () => void // the image, with where to lay it
    onremove: () => void
    onclose: () => void // the cross
  }
  const { template, dragged = null, onimport, onresize, onmove, onshare, onremove, onclose }: Props = $props()

  let status = $state('')
  let side = $state(0) // the thumbnail's: as tall as the text and button beside it (CSS cannot square a stretched box)
  const thumb = $derived(template && pngUrl(template.picture)) // follows each resize
  let removed = false // the bin was just pressed: the focus goes to picking another image, not lost with the bin

  function focusIfRemoved(el: HTMLElement) {
    if (removed) el.querySelector('button')?.focus()
    removed = false
  }

  async function choose(file: File) {
    status = (await onimport(file)) ?? ''
  }

  // Number fields as wide as what they hold (plus their padding and border), while typing too: a fixed width leaves
  // a short number far from its neighbours.
  const fit = (text: string, extra: string) => `calc(${String(Math.max(text.length, 1))}ch + ${extra})`
  const hundredths = (n: number) => Math.round(n * 100) / 100
  const NO_SPIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none' // arrow keys still step

  /** A typed number, once confirmed (Enter or leaving the field): applied if it is a new whole number; the field then
   *  shows the template as it ended up (stopped at the board's edge, capped at its width, or unchanged). */
  async function typed(field: HTMLInputElement, now: () => number, apply: (n: number) => void, round = Math.round) {
    const n = round(Number(field.value))
    if (field.value.trim() !== '' && Number.isFinite(n) && n !== now()) {
      apply(n)
      await tick()
    }
    field.value = String(now())
    field.dispatchEvent(new Event('input', { bubbles: true })) // refits it
  }
</script>

{#if !template}
  <TopBar label="Modèle" text="Quel modèle reproduire ?" {status} mode={false} {onclose}>
    <!-- One column: in the wrapping row, two items would size the bar as if side by side. -->
    <div class="flex flex-col items-start gap-2" use:focusIfRemoved>
      <FilePicker onpick={(file: File) => void choose(file)} />
      <small class="hint text-sm">Visible pour toi seulement.</small>
    </div>
  </TopBar>
{:else}
  {@const box = dragged ?? { x: template.x, y: template.y, w: template.picture.width, h: template.picture.height }}
  {@const w = box.w}
  {@const sourceWidth = template.source.width}
  {@const scale = hundredths(w / sourceWidth)}
  <TopBar label="Modèle" text="Glisser pour déplacer, tirer un coin pour redimensionner." {onclose}>
    <span class="sr-only">Au clavier : les flèches déplacent le modèle, Entrée le pose.</span>
    <div class="flex items-center gap-2" role="group" aria-label="Position du coin en haut à gauche">
      {#each [['x', box.x], ['y', box.y]] as const as [axis, value] (axis)}
        <label class="flex items-center gap-1">
          <span>{axis}</span>
          <Input
            type="number"
            step="1"
            class={`px-1.5 tabular-nums ${NO_SPIN}`}
            style={`width: ${fit(String(value), '16px')}`}
            {value}
            oninput={(e: Event & { currentTarget: HTMLInputElement }) => {
              e.currentTarget.style.width = fit(e.currentTarget.value, '16px')
            }}
            onchange={(e: Event & { currentTarget: HTMLInputElement }) => {
              void typed(
                e.currentTarget,
                () => value,
                (n) => {
                  onmove(axis === 'x' ? n : template.x, axis === 'y' ? n : template.y)
                },
              )
            }}
          />
        </label>
      {/each}
    </div>
    <!-- As tall as the fields beside it (32 px with its border): smaller buttons inside. -->
    <div class="flex h-8 items-center rounded-md border-2 border-foreground" role="group" aria-label="Taille">
      <Tip label="Réduire" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="size-7"
            aria-label="Réduire"
            onclick={() => onresize(stepWidth(w, sourceWidth, -1))}
          >
            <Minus aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
      <Input
        type="number"
        min="1"
        step="1"
        aria-label="Largeur"
        class={`border-0 bg-transparent px-0.5 text-center tabular-nums ${NO_SPIN}`}
        style={`width: ${fit(String(w), '4px')}`}
        value={w}
        oninput={(e: Event & { currentTarget: HTMLInputElement }) => {
          e.currentTarget.style.width = fit(e.currentTarget.value, '4px')
        }}
        onchange={(e: Event & { currentTarget: HTMLInputElement }) => {
          void typed(
            e.currentTarget,
            () => w,
            (n) => {
              onresize(Math.max(1, n))
            },
          )
        }}
      />
      <span class="pr-1 tabular-nums">{`× ${String(Math.round(box.h))}`}</span>
      <Tip label="Agrandir" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="size-7"
            aria-label="Agrandir"
            onclick={() => onresize(stepWidth(w, sourceWidth, 1))}
          >
            <Plus aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
    </div>
    <label class="flex items-center gap-1" title="Échelle par rapport à l'image d'origine">
      <span aria-hidden="true">×</span>
      <Input
        type="number"
        min="0.01"
        step="any"
        aria-label="Échelle par rapport à l'image d'origine"
        class={`px-1.5 tabular-nums ${NO_SPIN}`}
        style={`width: ${fit(String(scale), '16px')}`}
        value={scale}
        oninput={(e: Event & { currentTarget: HTMLInputElement }) => {
          e.currentTarget.style.width = fit(e.currentTarget.value, '16px')
        }}
        onchange={(e: Event & { currentTarget: HTMLInputElement }) => {
          void typed(
            e.currentTarget,
            () => scale,
            (k) => {
              onresize(Math.max(1, Math.round(sourceWidth * k)))
            },
            hundredths,
          )
        }}
      />
    </label>
    <Tip label="Supprimer" side="bottom">
      {#snippet children(props)}
        <Button
          {...props}
          variant="destructive"
          size="icon"
          aria-label="Supprimer"
          onclick={() => {
            removed = true
            onremove()
          }}
        >
          <Trash aria-hidden="true" />
        </Button>
      {/snippet}
    </Tip>
    {#snippet footer()}
      <div class="flex gap-3">
        <div class="relative shrink-0 rounded-sm border-2 border-foreground bg-white" style:width={`${String(side)}px`}>
          <img class="absolute inset-0 size-full object-contain [image-rendering:pixelated]" src={thumb} alt="" />
        </div>
        <!-- No width of its own: it wraps to the controls above instead of stretching the bar. -->
        <div class="w-0 grow" bind:offsetHeight={side}>
          <p class="leading-snug font-normal">Envoie ce modèle à d'autres.</p>
          <Button class="mt-2" onclick={onshare}><Share aria-hidden="true" />Partager</Button>
        </div>
      </div>
    {/snippet}
  </TopBar>
{/if}
