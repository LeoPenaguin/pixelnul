<!-- Moderation, board tab: the tools used on the board (zones, stickers), the welcome image, an image to lay. -->
<script lang="ts">
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'
  import { Label } from '../ui/label'

  type Props = {
    onselect: () => void // closes the dialog, then starts drawing the zones to paint over
    onstickers: () => void // likewise, to paste stickers
    onstamp: (file: File, x: number, y: number) => Promise<string | null> // lays an image centred on x, y
    onwelcome: () => Promise<string | null> // lays the welcome image back on 0, 0
  }
  const { onselect, onstickers, onstamp, onwelcome }: Props = $props()

  const id = $props.id()
  let sx = $state(0)
  let sy = $state(0)
  let status = $state('')

  async function stamp(lay: () => Promise<string | null>) {
    status = 'Pose en cours…'
    status = (await lay()) ?? 'Image posée'
  }
</script>

<p>Ces outils ferment la fenêtre et s'utilisent sur la toile.</p>
<div class="flex flex-wrap items-center gap-2">
  <Button onclick={onselect}>Repeindre des zones</Button>
  <Button onclick={onstickers}>Coller des stickers</Button>
</div>
<h3>Accueil</h3>
<p>La tête de chat et « Salut ! », au centre de la toile (0, 0), là où la vue s'ouvre.</p>
<Button onclick={() => void stamp(onwelcome)}>Poser l'accueil</Button>
<h3>Poser une image</h3>
<p>Un PNG : chaque couleur devient la plus proche de la palette, la transparence laisse la toile telle quelle.</p>
<form
  onsubmit={(e) => {
    e.preventDefault()
    const file = new FormData(e.currentTarget).get('image') as File // required: always there
    void stamp(() => onstamp(file, sx, sy))
  }}
>
  <Label for={`${id}-image`}>Image</Label>
  <!-- Native: the Input binds a value, which a file input refuses. Its button gets the buttons' look. -->
  <input
    class="block text-sm file:mr-2 file:h-8 file:cursor-pointer file:rounded-md file:border-2 file:border-foreground file:bg-background file:px-2.5 file:font-medium hover:file:bg-secondary"
    id={`${id}-image`}
    name="image"
    type="file"
    accept="image/png"
    required
  />
  <div class="mt-2 flex flex-wrap items-center gap-2">
    <Label for={`${id}-x`}>Centre en x</Label>
    <Input class="w-24" id={`${id}-x`} type="number" bind:value={sx} required />
    <Label for={`${id}-y`}>y</Label>
    <Input class="w-24" id={`${id}-y`} type="number" bind:value={sy} required />
    <Button type="submit">Poser</Button>
  </div>
  <span class="hint mt-1.5 block min-h-lh" role="status">{status}</span>
</form>
