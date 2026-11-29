<!-- What the site is, its rules, where to support it, follow it and find the code, its version, and the welcome tour to replay. -->
<script lang="ts">
  import GitHub from '~icons/mingcute/github-line'
  import Heart from '~icons/mingcute/heart-line'
  import Instagram from '~icons/mingcute/instagram-line'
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
  <p>
    pixelnul est une toile collaborative de 1280 × 720 pixels : chacun peut y poser des pixels, en direct avec tout le
    monde.
  </p>
  <p>
    Pour que chacun ait sa place, on dispose d'un nombre limité de pixels d'affilée ; le compteur en bas de l'écran se
    recharge avec le temps. Pour peindre, on se connecte (Google ou Discord) et on choisit un pseudo ; regarder reste
    libre.
  </p>
  <p>Le site est gratuit, sans pub ni pistage ; les dons aident à payer le serveur.</p>
  <div class="my-3 flex flex-wrap gap-2">
    <Button href="https://ko-fi.com/pixelnul" target="_blank" rel="noopener noreferrer"
      ><Heart aria-hidden="true" />Soutiens pixelnul</Button
    >
    <Button href="https://www.instagram.com/pixelnul" target="_blank" rel="noopener noreferrer"
      ><Instagram aria-hidden="true" />Suis-nous sur Instagram</Button
    >
    <Button href="https://github.com/LeoPenaguin/pixelnul" target="_blank" rel="noopener noreferrer"
      ><GitHub aria-hidden="true" />Le code source</Button
    >
  </div>
  <p>
    <a
      href={`https://github.com/LeoPenaguin/pixelnul/releases/tag/v${VERSION}`}
      target="_blank"
      rel="noopener noreferrer">{`Version ${VERSION}`}</a
    >
  </p>
  <!-- Bottom right, like the welcome dialog's button. -->
  <div class="mt-4 flex justify-end">
    <Button
      onclick={() => {
        modal.close()
        onwelcome()
      }}>Revoir la présentation</Button
    >
  </div>
</Modal>

<style>
  a {
    color: var(--active);
    font-weight: var(--font-weight-bold);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
</style>
