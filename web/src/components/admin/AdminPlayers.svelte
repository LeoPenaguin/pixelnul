<!-- Moderation, players tab: ban the owner of a pseudo, or lift the ban. -->
<script lang="ts">
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'
  import { Label } from '../ui/label'

  type Props = { onban: (pseudo: string, banned: boolean) => Promise<string | null> } // resolves to a refusal
  const { onban }: Props = $props()

  const id = $props.id()
  let pseudo = $state('')
  let status = $state('')

  async function ban(banned: boolean) {
    const trimmed = pseudo.trim()
    status = (await onban(trimmed, banned)) ?? `${trimmed} : ${banned ? 'compte banni' : 'bannissement levé'}`
  }
</script>

<p>Un joueur banni ne peut plus poser de pixels, tout de suite.</p>
<form
  onsubmit={(event) => {
    event.preventDefault()
    void ban(true)
  }}
>
  <Label for={`${id}-pseudo`}>Pseudo</Label>
  <div class="mt-2 flex flex-wrap items-center gap-2">
    <Input class="flex-1" id={`${id}-pseudo`} bind:value={pseudo} maxlength={20} required />
    <Button type="submit">Bannir</Button>
    <Button onclick={() => void ban(false)} disabled={!pseudo.trim()}>Débannir</Button>
  </div>
  <span class="hint mt-1.5 block empty:mt-0" role="status">{status}</span>
</form>
