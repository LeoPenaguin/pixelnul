<!-- Report: the drawing around the pixel picked on the board, or a bug, to the moderators. -->
<script lang="ts">
  import type { Point } from '../../lib/engine/camera'
  import { NEEDS_COMMENT, REASONS } from '../../lib/reasons'
  import Modal from '../shared/Modal.svelte'
  import { Button } from '../ui/button'
  import { Label } from '../ui/label'
  import { Textarea } from '../ui/textarea'

  type Props = {
    onsend: (x: number, y: number, reason: string, comment: string) => Promise<string | null> // resolves to a refusal
  }
  const { onsend }: Props = $props()

  const MAX_COMMENT = 500 // characters, as the server allows

  const id = $props.id()
  let modal: { open: () => void }
  let at = $state<Point>({ x: 0, y: 0 })
  let reason = $state('hate')
  let comment = $state('')
  let error = $state('')
  let sending = $state(false)
  let sent = $state(false)
  const bug = $derived(reason === 'bug')
  const drawing = Object.entries(REASONS).filter(([value]) => value !== 'bug') // a bug has its own button
  const needed = $derived(NEEDS_COMMENT.includes(reason))

  /** Opens on the picked pixel, or, with bug, for a bug (no place, no reason to pick). */
  export function open(point: Point, isBug = false) {
    at = { ...point }
    reason = isBug ? 'bug' : 'hate'
    comment = error = ''
    sent = false
    modal.open()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    sending = true
    error = (await onsend(at.x, at.y, reason, comment.trim())) ?? ''
    sending = false
    sent = !error
  }
</script>

<Modal bind:this={modal} title={bug ? 'Signaler un bug' : 'Signaler un dessin'}>
  {#if sent}
    <p role="status">Merci, c'est envoyé : la modération va regarder.</p>
  {:else}
    <form onsubmit={submit}>
      {#if !bug}
        <p>{`Le dessin autour de ${String(at.x)}, ${String(at.y)} sera montré à la modération.`}</p>
        <fieldset class="mb-3">
          <legend class="mb-1.5">Qu'est-ce qui ne va pas ?</legend>
          {#each drawing as [value, label] (value)}
            <label class="flex items-center gap-2 py-0.5 font-normal">
              <input
                class="accent-foreground"
                type="radio"
                name={`${id}-reason`}
                checked={reason === value}
                onchange={() => (reason = value)}
              /><span>{label}</span>
            </label>
          {/each}
        </fieldset>
      {/if}
      <Label for={`${id}-comment`}>{needed ? 'Description' : 'Précisions (facultatif)'}</Label>
      <Textarea
        class="mt-1.5"
        id={`${id}-comment`}
        bind:value={comment}
        rows={3}
        maxlength={MAX_COMMENT}
        required={needed}
        aria-invalid={error ? 'true' : undefined}
      />
      {#if error}<small class="mt-1.5 block text-sm font-medium text-destructive" role="alert">{error}</small>{/if}
      <Button class="mt-3" type="submit" disabled={sending}>Envoyer</Button>
    </form>
  {/if}
</Modal>
