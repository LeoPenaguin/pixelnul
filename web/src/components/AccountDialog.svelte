<!-- Account: sign in (signed out), choose a pseudo (first sign-in), or manage it (pseudo, sign out, delete). -->
<script lang="ts">
  import { tick } from 'svelte'
  import Discord from '~icons/mingcute/discord-fill'
  import Google from '~icons/mingcute/google-fill'
  import type { User } from '../lib/api'
  import { PSEUDO_RULE, validPseudo } from '../lib/pseudo'
  import Modal from './shared/Modal.svelte'
  import PixelCat from './shared/PixelCat.svelte'
  import { Button } from './ui/button'
  import { Input } from './ui/input'
  import { Label } from './ui/label'
  import { Separator } from './ui/separator'

  type Props = {
    user: User | null
    providers: string[] // sign-in services, in the order the server gives
    onsave: (pseudo: string) => Promise<string | null> // resolves to the reason of a refusal
    onsignout: () => Promise<void>
    ondelete: () => Promise<void>
  }
  const { user, providers, onsave, onsignout, ondelete }: Props = $props()

  // Brand colours on the icons only: the buttons keep the house look.
  const PROVIDERS: Record<string, { label: string; Icon: typeof Google; color: string } | undefined> = {
    google: { label: 'Google', Icon: Google, color: '#4285f4' },
    discord: { label: 'Discord', Icon: Discord, color: '#5865f2' },
  }

  const id = $props.id()
  let modal: { open: () => void; close: () => void }
  let draft = $state('')
  let error = $state('')
  let saving = $state(false)
  let confirming = $state(false) // second step of the deletion
  let input = $state<HTMLInputElement | null>(null)
  let deleteButton = $state<HTMLElement | null>(null)

  let saved = '' // the pseudo when opened
  const changed = $derived(draft.trim() !== saved)
  // Said as soon as it is typed, before the server would refuse it; an empty field just waits.
  const broken = $derived(draft.trim() !== '' && changed && !validPseudo(draft.trim()))

  const title = $derived.by(() => {
    if (!user) return 'Se connecter'
    return user.pseudo ? 'Mon compte' : 'Choisis ton pseudo'
  })

  export function open() {
    saved = user?.pseudo ?? ''
    draft = saved
    error = ''
    confirming = false
    modal.open()
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    saving = true
    error = (await onsave(draft.trim())) ?? ''
    saving = false
    if (!error) modal.close()
  }

  /** Back from the confirmation, focus on the button that opened it. */
  async function cancel() {
    confirming = false
    await tick()
    deleteButton?.focus()
  }

  async function then(action: () => Promise<void>) {
    await action()
    modal.close()
  }
</script>

<!-- Straight to the pseudo, rather than the close button. -->
<Modal bind:this={modal} {title} initialFocus={() => input ?? undefined}>
  {#if !user}
    <p>
      Il faut que tu te connectes pour poser un pixel, mais promis, on garde juste ton identifiant (pas ton nom, ni ton
      e-mail).
    </p>
    <!-- Links: the provider's page opens in this tab. -->
    <div class="flex flex-col gap-2">
      {#each providers as name (name)}
        {@const provider = PROVIDERS[name]}
        {#if provider}
          <Button href={`/api/auth/${name}/login`} size="lg">
            <provider.Icon aria-hidden="true" style={`color: ${provider.color}`} />{`Continuer avec ${provider.label}`}
          </Button>
        {/if}
      {/each}
    </div>
  {:else}
    {#if user.pseudo}
      {@const provider = PROVIDERS[user.provider]}
      <div class="mb-4 flex items-center gap-3">
        <!-- Scared while the deletion waits for confirmation. -->
        <span class="avatar"><PixelCat mood={confirming ? 'scared' : 'idle'} size={48} /></span>
        <div class="min-w-0">
          <p class="m-0 truncate text-lg font-bold tracking-tight">{user.pseudo}</p>
          <!-- Accounts are not linked across services: the other one would open a new account. -->
          {#if provider}
            <p class="hint m-0 flex items-center gap-1.5 text-xs">
              <provider.Icon aria-hidden="true" style={`color: ${provider.color}`} />{`Connecté avec ${provider.label}`}
            </p>
          {/if}
        </div>
      </div>
    {:else}
      <p>Il s'affichera dans l'historique des pixels que tu poses.</p>
    {/if}
    <form onsubmit={save}>
      <Label for={`${id}-pseudo`} class="mb-1.5">Pseudo</Label>
      <div class="flex flex-wrap items-center gap-2">
        <Input
          class="flex-1 bg-background focus-visible:bg-secondary"
          bind:ref={input}
          id={`${id}-pseudo`}
          bind:value={draft}
          autocomplete="nickname"
          maxlength={20}
          required
          aria-invalid={error || broken ? 'true' : undefined}
          aria-describedby={`${id}-error ${id}-rules`}
        />
        <Button type="submit" disabled={saving || !changed || broken}>Enregistrer</Button>
      </div>
      {#if error}
        <small id={`${id}-error`} class="mt-1.5 block text-sm font-medium text-destructive" role="alert">{error}</small>
      {/if}
      <!-- What the server checks (account.SetPseudo), said before it refuses; the first one in red as soon as it is broken. -->
      <ul id={`${id}-rules`} class="hint mt-2 mb-0 list-disc pl-5 text-sm">
        <li class={broken ? 'font-medium text-destructive' : undefined}>{`${PSEUDO_RULE}.`}</li>
        <li>Unique : Léo et LEO comptent comme le même pseudo.</li>
        <li>Un changement par semaine.</li>
        <li>Certains noms sont réservés (admin, modo…).</li>
      </ul>
    </form>
    {#if user.pseudo}
      <Button class="mt-4 w-full" onclick={() => void then(onsignout)}>Se déconnecter</Button>
      <Separator class="my-4 border-dashed" />
      {#if confirming}
        <div role="alert">
          <p class="mb-1 font-bold">Supprimer ton compte ?</p>
          <p>Ton pseudo disparaît. Tes pixels restent sur la toile, sans nom.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <!-- Focus on the safe choice. -->
          <Button {@attach (element: HTMLElement) => element.focus()} onclick={() => void cancel()}>Annuler</Button>
          <Button variant="destructive" onclick={() => void then(ondelete)}>Supprimer</Button>
        </div>
      {:else}
        <Button class="text-destructive" bind:ref={deleteButton} onclick={() => (confirming = true)}>
          Supprimer mon compte
        </Button>
      {/if}
    {/if}
  {/if}
</Modal>

<style>
  /* Pixel the cat, as the account's face. */
  .avatar {
    flex: none;
    padding: 6px;
    border: var(--stroke) solid var(--ink);
    border-radius: var(--radius);
    background: var(--highlight);
  }
</style>
