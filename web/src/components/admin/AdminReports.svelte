<!-- Moderation, reports tab: the pending reports, each to go and see or to dismiss. -->
<script lang="ts">
  import type { Report } from '../../lib/api'
  import { REASONS } from '../../lib/reasons'
  import { ago } from '../../lib/time'
  import { Button } from '../ui/button'

  type Props = {
    reports: Report[]
    status: string // what the last action did
    now: number
    onjump: (r: Report) => void
    ondismiss: (r: Report) => void
  }
  const { reports, status, now, onjump, ondismiss }: Props = $props()
</script>

{#if reports.length === 0}
  <p>Aucun signalement en attente.</p>
{:else}
  <ul class="flex flex-col gap-2.5">
    {#each reports as r (r.id)}
      <li class="-mx-(--pad-x) border-b-(length:--stroke) border-foreground px-(--pad-x) pb-2.5">
        <strong class="block font-bold">{REASONS[r.reason]}</strong>
        <span class="text-xs text-muted-foreground">
          {`${String(r.x)}, ${String(r.y)} · ${ago(r.at, now)} · ${r.by || 'anonyme'}`}
        </span>
        {#if r.comment}<p class="mt-1 mb-0 wrap-anywhere whitespace-pre-line">{r.comment}</p>{/if}
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" aria-label={`Voir ${String(r.x)}, ${String(r.y)}`} onclick={() => onjump(r)}>Voir</Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Classer le signalement en ${String(r.x)}, ${String(r.y)}`}
            onclick={() => ondismiss(r)}
          >
            Classer
          </Button>
        </div>
      </li>
    {/each}
  </ul>
{/if}
<span class="hint mt-1.5 block min-h-lh" role="status">{status}</span>
