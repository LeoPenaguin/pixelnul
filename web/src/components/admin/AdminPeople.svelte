<!-- Moderation, for the board's owners: give someone a role by pseudo, or take it back. -->
<script lang="ts">
  import { LATER, type Person, type Role } from '../../lib/api'
  import RadioList from '../shared/RadioList.svelte'
  import { Button } from '../ui/button'
  import { Input } from '../ui/input'
  import { Label } from '../ui/label'
  import { ROLE_NAMES, ROLES } from './choices'

  type Props = {
    onload: () => Promise<Person[]>
    onrole: (pseudo: string, role: Role | '') => Promise<string | null> // '' takes the role back; resolves to a refusal
  }
  const { onload, onrole }: Props = $props()

  const id = $props.id()
  let people = $state<Person[]>([])
  let pseudo = $state('')
  let role = $state<Role>('admin')
  let status = $state('')

  async function load() {
    try {
      people = await onload()
    } catch {
      status = LATER
    }
  }

  async function give(name: string, given: Role | '') {
    const refusal = await onrole(name, given)
    status = refusal ?? `${name} : ${given ? ROLE_NAMES[given].toLowerCase() : 'rôle retiré'}`
    if (!refusal) await load()
  }

  $effect(() => void load())
</script>

<p>Un administrateur modère avec toi. Joueurs et spectateurs comptent quand la toile est sur invitation.</p>
<form
  onsubmit={(event) => {
    event.preventDefault()
    void give(pseudo.trim(), role)
  }}
>
  <Label for={`${id}-pseudo`}>Pseudo à qui donner un rôle</Label>
  <Input class="mt-2" id={`${id}-pseudo`} bind:value={pseudo} maxlength={20} required />
  <p id={`${id}-role`} class="mt-3 mb-1.5 text-sm font-medium">Rôle</p>
  <RadioList
    label={`${id}-role`}
    options={ROLES}
    value={role}
    onchange={(value: Role) => {
      role = value
    }}
  />
  <Button class="mt-3" type="submit">Donner le rôle</Button>
</form>
{#if people.length}
  <ul class="mt-3 flex list-none flex-col gap-2 p-0">
    {#each people as person (person.pseudo)}
      <li class="flex items-center gap-2">
        <span class="flex-1 truncate">{`${person.pseudo} · ${ROLE_NAMES[person.role]}`}</span>
        <Button aria-label={`Retirer le rôle de ${person.pseudo}`} onclick={() => void give(person.pseudo, '')}>
          Retirer
        </Button>
      </li>
    {/each}
  </ul>
{/if}
<span class="hint mt-1.5 block empty:mt-0" role="status">{status}</span>
