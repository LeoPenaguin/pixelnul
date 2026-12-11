<!-- Moderation, for the board's owners: who may see it and who may place pixels on it. -->
<script lang="ts">
  import RadioList from '../shared/RadioList.svelte'
  import { Button } from '../ui/button'
  import { PLACE, SEE } from './choices'

  type Props = {
    see: string
    place: string
    onsave: (see: string, place: string) => Promise<string | null> // resolves to a refusal
  }
  const { see, place, onsave }: Props = $props()

  const id = $props.id()
  // A draft, saved only on demand: the props are the board as it is.
  // svelte-ignore state_referenced_locally
  let draft = $state({ see, place })
  let status = $state('')

  async function save() {
    status = (await onsave(draft.see, draft.place)) ?? 'Accès enregistré'
  }
</script>

<p id={`${id}-see`} class="mb-1.5 text-sm font-medium">Qui voit la toile</p>
<RadioList
  label={`${id}-see`}
  options={SEE}
  value={draft.see}
  onchange={(value: string) => {
    draft.see = value
  }}
/>
<p id={`${id}-place`} class="mt-3 mb-1.5 text-sm font-medium">Qui pose des pixels</p>
<RadioList
  label={`${id}-place`}
  options={PLACE}
  value={draft.place}
  onchange={(value: string) => {
    draft.place = value
  }}
/>
<Button class="mt-3" onclick={() => void save()}>Enregistrer</Button>
<span class="hint mt-1.5 block empty:mt-0" role="status">{status}</span>
