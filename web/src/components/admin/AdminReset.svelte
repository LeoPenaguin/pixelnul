<!-- Moderation, reset tab: empties the board, once the word is typed in full. -->
<script lang="ts">
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'
  import { Label } from '../ui/label'

  type Props = { onreset: () => Promise<string | null> } // resolves to a refusal
  const { onreset }: Props = $props()

  const id = $props.id()
  let confirm = $state('')
  let status = $state('')

  async function reset() {
    status = 'Effacement…'
    status = (await onreset()) ?? 'Toile effacée'
    confirm = '' // asked again for the next time
  }
</script>

<p>
  Remet tous les pixels en blanc, pour tout le monde, d'un coup. La toile d'avant reste en sauvegarde sur le serveur
  (jusqu'au prochain effacement).
</p>
<form
  onsubmit={(e) => {
    e.preventDefault()
    void reset()
  }}
>
  <Label for={`${id}-confirm`}>Tape EFFACER pour confirmer</Label>
  <div class="mt-2 flex flex-wrap items-center gap-2">
    <Input class="flex-1" id={`${id}-confirm`} bind:value={confirm} autocomplete="off" />
    <Button type="submit" variant="destructive" disabled={confirm !== 'EFFACER'}>Effacer la toile</Button>
  </div>
  <span class="hint mt-1.5 block min-h-lh" role="status">{status}</span>
</form>
