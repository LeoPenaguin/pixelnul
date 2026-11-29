<!-- What the site is, why it exists, where to support it, follow it and find the code, its version, and the welcome
     tour to replay. The link colours come from the board's palette. -->
<script lang="ts">
  import GitHub from '~icons/mingcute/github-fill'
  import Heart from '~icons/mingcute/heart-fill'
  import Instagram from '~icons/mingcute/instagram-fill'
  import Modal from './shared/Modal.svelte'
  import { Button } from './ui/button'
  import { VERSION } from '$lib/version'

  type Props = { onwelcome: () => void }
  const { onwelcome }: Props = $props()

  let modal: { open: () => void; close: () => void }

  export function open() {
    modal.open()
  }
</script>

<Modal bind:this={modal} title="À propos">
  <div class="hero">
    <img class="cat" src="/favicon.svg" alt="" width="56" height="56" />
    <p>
      <strong class="name">pixelnul</strong><br />Une toile de 1280 × 720 pixels que tout le monde peint en même temps,
      en direct.
    </p>
  </div>

  <h3>Pourquoi pixelnul ?</h3>
  <p>
    pixelnul, c'est un projet qui me tient à cœur depuis longtemps et sur lequel j'ai recommencé à travailler récemment.
    Je l'ai construit pour le plaisir, en y mettant toute ma créativité, et il me sert aussi de vitrine pour mon CV.
  </p>

  <h3>Soutenir et suivre</h3>
  <p>Le site tourne sur un serveur que je paie moi-même : chaque café aide à garder la toile allumée. Merci !</p>
  <div class="my-3 flex flex-wrap gap-2">
    <Button class="kofi" href="https://ko-fi.com/pixelnul" target="_blank" rel="noopener noreferrer">
      <Heart aria-hidden="true" />Soutenir pixelnul
    </Button>
    <Button class="instagram" href="https://www.instagram.com/pixelnul" target="_blank" rel="noopener noreferrer">
      <Instagram aria-hidden="true" />pixelnul sur Instagram
    </Button>
    <Button class="code" href="https://github.com/LeoPenaguin/pixelnul" target="_blank" rel="noopener noreferrer">
      <GitHub aria-hidden="true" />Le code source
    </Button>
  </div>

  <div class="footer">
    <a
      href={`https://github.com/LeoPenaguin/pixelnul/releases/tag/v${VERSION}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {`Version ${VERSION}`}
    </a>
    <Button
      onclick={() => {
        modal.close()
        onwelcome()
      }}
    >
      Revoir la présentation
    </Button>
  </div>
</Modal>

<style>
  /* The cat and the name on a lime card. */
  .hero {
    display: flex;
    gap: 14px;
    align-items: center;
    padding: 12px 14px;
    border-radius: var(--radius);
    background: var(--highlight);
  }
  .cat {
    flex: none;
    image-rendering: pixelated;
  }
  .name {
    font-size: var(--text-lg);
    letter-spacing: var(--tracking-tight);
  }
  p {
    font-size: 14px;
    line-height: 1.5;
  }
  p + p {
    margin-top: 8px;
  }
  /* Each link in a strong colour with white text (contrast at least 4.5:1: the palette's red is 4.55), darker on
     hover so it never drops below. */
  .my-3 :global(a) {
    color: #fff;
  }
  .my-3 :global(.kofi) {
    background: #e52521;
  }
  .my-3 :global(.instagram) {
    background: #c13584;
  }
  .my-3 :global(.code) {
    background: #24292f;
  }
  .my-3 :global(a:hover) {
    filter: brightness(0.88);
  }
  /* Version and replay, under a dashed rule. */
  .footer {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    margin-top: 16px;
    padding-top: 12px;
    border-top: 2px dashed var(--ink);
  }
  a:not([data-slot]) {
    color: var(--active);
    font-weight: var(--font-weight-bold);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
</style>
