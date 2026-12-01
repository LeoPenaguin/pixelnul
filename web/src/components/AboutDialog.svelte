<!-- What the site is, why it exists, where to support it, follow it and find the code, its version, and the welcome
     tour to replay. The link colours come from the board's palette. -->
<script lang="ts">
  import GitHub from '~icons/mingcute/github-fill'
  import Heart from '~icons/mingcute/heart-fill'
  import Instagram from '~icons/mingcute/instagram-fill'
  import Modal from './shared/Modal.svelte'
  import PixelCat from './shared/PixelCat.svelte'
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
    <PixelCat size={56} />
    <p>
      <strong class="name pixel">pixelnul</strong><br />Une toile de pixels, en direct.
    </p>
  </div>

  <h3>Pourquoi pixelnul ?</h3>
  <p>
    J'ai appelé ce site pixelnul parce que mon chat s'appelle Pixel et que quand j'ai choisi un nom de domaine, il m'a
    mordu.
  </p>
  <p>
    Un projet perso, commencé il y a longtemps et repris récemment. Construit pour le plaisir, et aussi pour montrer ce
    que je sais faire.
  </p>

  <h3>Soutenir et suivre</h3>
  <p>Le serveur est payé de ma poche. Un café aide à garder la toile allumée. Merci !</p>
  <div class="my-3 flex flex-wrap gap-2">
    <Button
      class="kofi"
      href="https://ko-fi.com/pixelnul"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Offrir un café sur Ko-fi"
    >
      <Heart aria-hidden="true" />Offrir un café
    </Button>
    <Button
      class="instagram"
      href="https://www.instagram.com/pixelnul"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="pixelnul sur Instagram"
    >
      <Instagram aria-hidden="true" />Instagram
    </Button>
    <Button
      class="code"
      href="https://github.com/LeoPenaguin/pixelnul"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Code source sur GitHub"
    >
      <GitHub aria-hidden="true" />Code source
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
  /* The cat and the name on a yellow card, stuck on slightly askew like a sticker: the one crooked thing on the
     site, on purpose. */
  .hero {
    display: flex;
    gap: 14px;
    align-items: center;
    margin: 4px 6px 0;
    padding: 12px 14px;
    border: 2px solid var(--ink);
    border-radius: var(--radius);
    background: var(--highlight);
    box-shadow: 2px 2px 0 var(--ink);
    rotate: -1.5deg;
  }
  /* No bottom margin from the dialog text rule, so the text centres on the cat. */
  .hero p {
    margin: 0;
  }
  .name {
    display: inline-block;
    font-size: 28px;
    margin-bottom: 4px;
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
