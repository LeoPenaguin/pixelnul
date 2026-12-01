<script lang="ts">
  import PixelCat from './shared/PixelCat.svelte'
</script>

<!-- Shown instead of the board while the server cannot be reached on load. The app retries on its own. -->
<div class="panel down" role="alert">
  <!-- Pixel looks around, puzzled, until the server is back. -->
  <div class="cat"><PixelCat mood="lost" size={64} /></div>
  <h1 class="pixel">Petit souci technique</h1>
  <p>Le serveur ne répond pas pour le moment. On réessaie tout seuls, pas besoin de recharger la page.</p>
  <p class="retry">Nouvel essai en cours<span class="dots" aria-hidden="true">…</span></p>
</div>

<style>
  .down {
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(340px, calc(100vw - 48px));
    padding: 24px;
    text-align: center;
    line-height: 1.5;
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
    font-weight: var(--font-weight-normal);
    color: var(--muted-foreground);
  }
  .retry {
    margin-top: 12px;
    font-size: var(--text-xs);
    color: var(--muted-foreground);
  }
  .dots {
    animation: blink 1.4s steps(2) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.2;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dots {
      animation: none;
    }
  }
</style>
