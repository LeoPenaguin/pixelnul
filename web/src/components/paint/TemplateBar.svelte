<!-- The player's template: an image to paint by, over the board, seen by them only. Without one: pick an image. With
     one, being placed: it is moved and resized by hand on the board (or the arrows, the size buttons, or typed position and
     width, to lay one shared by someone else; « Partager » sends the image with them), then laid (« Valider », or a click
     off it) or put back as it was (the cross: a new one goes away). -->
<script lang="ts">
  import Minus from '~icons/mingcute/minimize-fill'
  import Plus from '~icons/mingcute/add-fill'
  import Share from '~icons/mingcute/send-plane-fill'
  import Trash from '~icons/mingcute/delete-2-fill'
  import type { Template } from '../../lib/template'
  import FilePicker from '../shared/FilePicker.svelte'
  import Tip from '../shared/Tip.svelte'
  import TopBar from '../shared/TopBar.svelte'
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'

  type Props = {
    template: Template | null
    existing: boolean // laid before this edit, not just picked: it can be deleted
    onimport: (file: File) => Promise<string | null> // resolves to a refusal
    onresize: (width: number) => void
    onmove: (x: number, y: number) => void // top-left pixel
    onshare: () => void // the image, with where to lay it
    oncancel: () => void // the cross
    onvalidate: () => void
    onremove: () => void
    onclose: () => void // without a template: closes the bar
  }
  const { template, existing, onimport, onresize, onmove, onshare, oncancel, onvalidate, onremove, onclose }: Props =
    $props()

  let status = $state('')

  async function choose(file: File) {
    status = (await onimport(file)) ?? ''
  }

  // Number fields as wide as what they hold (plus their padding and border), while typing too: a fixed width leaves
  // a short number far from its neighbours.
  const fit = (text: string, extra: string) => `calc(${String(Math.max(text.length, 1))}ch + ${extra})`
  const NO_SPIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none' // arrow keys still step

  /** A typed number, once confirmed (Enter or leaving the field): applied if it is a new whole number, otherwise
   *  the field shows `current` again. */
  function typed(field: HTMLInputElement, current: number, apply: (n: number) => void) {
    const n = Math.round(Number(field.value))
    if (field.value.trim() === '' || !Number.isFinite(n) || n === current) {
      field.value = String(current)
      field.dispatchEvent(new Event('input', { bubbles: true })) // refits it
    } else apply(n)
  }
</script>

{#if !template}
  <TopBar
    label="Modèle"
    text="Choisir une image à reproduire. Visible pour toi seulement."
    {status}
    mode={false}
    {onclose}
  >
    <FilePicker onpick={(file: File) => void choose(file)} />
  </TopBar>
{:else}
  {@const w = template.picture.width}
  <TopBar label="Modèle" text="Glisser pour déplacer, tirer un coin pour redimensionner." onclose={oncancel}>
    <span class="sr-only">Au clavier : les flèches déplacent le modèle, Entrée le valide.</span>
    <div class="flex items-center gap-2" role="group" aria-label="Position du coin en haut à gauche">
      {#each [['x', template.x], ['y', template.y]] as const as [axis, value] (axis)}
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
              typed(e.currentTarget, value, (n) => {
                onmove(axis === 'x' ? n : template.x, axis === 'y' ? n : template.y)
              })
            }}
          />
        </label>
      {/each}
    </div>
    <div class="flex items-center rounded-md border-2 border-foreground" role="group" aria-label="Taille">
      <Tip label="Réduire" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Réduire"
            onclick={() => onresize(Math.max(1, Math.min(w - 1, Math.round(w / 1.1))))}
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
          typed(e.currentTarget, w, (n) => {
            onresize(Math.max(1, n))
          })
        }}
      />
      <span class="pr-1 tabular-nums">{`× ${String(template.picture.height)}`}</span>
      <Tip label="Agrandir" side="bottom">
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Agrandir"
            onclick={() => onresize(Math.max(w + 1, Math.round(w * 1.1)))}
          >
            <Plus aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
    </div>
    {#if existing}
      <Tip label="Supprimer" side="bottom">
        {#snippet children(props)}
          <Button {...props} variant="ghost" size="icon" aria-label="Supprimer" onclick={onremove}>
            <Trash aria-hidden="true" />
          </Button>
        {/snippet}
      </Tip>
    {/if}
    <Button variant="primary" onclick={onvalidate}>Valider</Button>
    <div class="flex basis-full items-center gap-2 pt-1">
      <Button onclick={onshare}><Share aria-hidden="true" />Partager</Button>
      <!-- No width of its own: it wraps to the controls above instead of stretching the bar. -->
      <small class="w-0 grow text-sm/tight"> Envoyer le modèle avec sa position, pour le poser au même endroit. </small>
    </div>
  </TopBar>
{/if}
