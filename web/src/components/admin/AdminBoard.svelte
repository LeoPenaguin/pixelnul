<!-- Moderation, board tab: the tools used on the board (zones), the welcome image. -->
<script lang="ts">
  import { Button } from '../ui/button'

  type Props = {
    onselect: () => void // closes the dialog, then starts drawing the zones to paint over
    onwelcome: () => Promise<string | null> // lays the welcome image back on 0, 0; resolves to a refusal
  }
  const { onselect, onwelcome }: Props = $props()

  let status = $state('')

  async function welcome() {
    status = 'Pose en cours…'
    status = (await onwelcome()) ?? 'Accueil posé'
  }
</script>

<p>Ces outils ferment la fenêtre et s'utilisent sur la toile.</p>
<Button onclick={onselect}>Repeindre ou effacer des zones</Button>
<h3>Accueil</h3>
<p>La tête de chat et « Salut ! », au centre de la toile (0, 0), là où la vue s'ouvre.</p>
<Button onclick={() => void welcome()}>Poser l'accueil</Button>
<span class="hint mt-1.5 block empty:mt-0" role="status">{status}</span>
