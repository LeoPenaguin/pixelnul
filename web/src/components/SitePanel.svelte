<!-- Site panel (top left, above the X / Y panel): brand | site links | account. -->
<script lang="ts">
  import Hammer from '~icons/mingcute/hammer-fill'
  import UserIcon from '~icons/mingcute/user-3-fill'
  import type { User } from '../lib/api'
  import Tip from './shared/Tip.svelte'
  import { Button } from './ui/button'
  import { Separator } from './ui/separator'

  // auth: sign-in on (otherwise no account button). user: null when signed out. onadmin: moderation (admins only).
  type Props = {
    onabout: () => void
    onstats: () => void
    auth: boolean
    user: User | null
    onaccount: () => void
    onadmin: () => void
  }
  const { onabout, onstats, auth, user, onaccount, onadmin }: Props = $props()
</script>

<header class="panel site">
  <!-- The logo is the favicon (Pixel-chat, 10 × 10 pixels): 3 px per pixel, 2 on phones to keep the panel on one row. -->
  <!-- Phones: the logo and the account keep the panel on one row; the words stay for screen readers. -->
  <span class="brand">
    <img class="max-[480px]:size-5" src="/favicon.svg" alt="" width="30" height="30" />
    <span class="pixel max-[480px]:sr-only">pixelnul</span>
  </span>
  <nav aria-label="Site">
    <Button variant="ghost" aria-haspopup="dialog" onclick={onstats}>Stats</Button>
    <Button variant="ghost" aria-haspopup="dialog" onclick={onabout}>À propos</Button>
    <!-- ponytail: no donate button until a donation page exists (git history has the heart button). -->
    {#if auth}
      <Separator orientation="vertical" decorative />
      {#if user?.admin}
        <Tip label="Modération" side="bottom">
          {#snippet children(props)}
            <Button {...props} variant="ghost" aria-haspopup="dialog" onclick={onadmin}>
              <Hammer aria-hidden="true" />
              <span class="sr-only">Modération</span>
            </Button>
          {/snippet}
        </Tip>
      {/if}
      <!-- Signed in: the pseudo is the name. -->
      <Button
        variant="ghost"
        aria-haspopup="dialog"
        aria-label={user ? `Mon compte : ${user.pseudo || 'pseudo à choisir'}` : undefined}
        onclick={onaccount}
      >
        <UserIcon aria-hidden="true" />
        <span>{user ? user.pseudo || 'Mon compte' : 'Se connecter'}</span>
      </Button>
    {/if}
  </nav>
</header>

<style>
  /* Positioned by App, in the top-left column. One row: brand, links, then the account. */
  .site {
    position: static;
    max-width: calc(100vw - 24px);
    display: flex;
    flex-wrap: wrap; /* on a phone: the links go to a second line, never off-screen */
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 10px;
  }
  /* A yellow label stuck in the panel's corner, edge to edge (it cancels the panel's padding), an ink edge
     where the links start. Not a button: no hover. */
  .brand {
    display: flex;
    align-items: center;
    align-self: stretch;
    gap: 8px;
    margin: -4px 0 -4px -10px;
    padding: 4px 10px;
    border-right: var(--stroke) solid var(--ink);
    border-radius: 5px 0 0 5px; /* the panel's 8 px corner, inside its 3 px border */
    background: var(--highlight);
  }
  nav {
    display: flex;
    align-items: center;
    gap: 4px;
  }
</style>
