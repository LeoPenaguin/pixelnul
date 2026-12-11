<!-- Shown instead of the board when the board cannot be seen: sign in (401), or not invited (403). -->
<script lang="ts">
  import PixelCat from './shared/PixelCat.svelte'
  import SignInButtons from './shared/SignInButtons.svelte'

  type Props = { status: number; providers: string[] }
  const { status, providers }: Props = $props()

  const TEXTS: Record<number, [string, string]> = {
    401: ['Toile privée', 'Connecte-toi pour la voir.'],
    403: ['Accès refusé', "Cette toile est réservée à ses invités : demande à son équipe de t'inviter."],
  }
  const [title, text] = $derived(TEXTS[status])
</script>

<main class="panel refused sheet">
  <div class="cat"><PixelCat mood="lost" size={64} /></div>
  <h1 class="pixel">{title}</h1>
  <p class="hint">{text}</p>
  {#if status === 401}<SignInButtons {providers} />{/if}
</main>

<style>
  .refused {
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(360px, calc(100vw - 48px));
    padding: 24px;
    text-align: center;
  }
  /* Room above the cat for its question mark. */
  .cat {
    display: flex;
    justify-content: center;
    margin: 20px 0 16px;
  }
  h1 {
    margin: 0 0 8px;
  }
  p {
    margin: 0;
  }
  /* Room above the sign-in buttons only: alone, the text ends the panel. */
  p:not(:last-child) {
    margin-bottom: 16px;
  }
</style>
