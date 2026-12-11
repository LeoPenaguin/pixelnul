<!-- Moderation (admins only), in tabs: pending reports; tools on the board (zones to paint over or erase, the
     welcome image) and, for its owners, who may see it and place pixels; ban or unban a player and, for its owners,
     give roles. The tabs' own state starts afresh each time it opens (the dialog's content only exists while open). -->
<script lang="ts">
  import { LATER, type Person, type Report, type Role } from '../../lib/api'
  import AdminAccess from './AdminAccess.svelte'
  import AdminBoard from './AdminBoard.svelte'
  import AdminPeople from './AdminPeople.svelte'
  import AdminPlayers from './AdminPlayers.svelte'
  import AdminReports from './AdminReports.svelte'
  import Modal from '../shared/Modal.svelte'
  import * as Tabs from '../ui/tabs'

  type Props = {
    now: number
    onreports: () => Promise<Report[]>
    ondismiss: (id: string) => Promise<void>
    onjump: (x: number, y: number) => void
    onselect: () => void // starts drawing the zones to paint over, on the board
    onban: (pseudo: string, banned: boolean) => Promise<string | null> // resolves to a refusal
    onwelcome: () => Promise<string | null> // lays the welcome image back on 0, 0; resolves to a refusal
    owner?: Owner // only for the board's owners
  }
  /** What only the board's owners change: its access settings and its people's roles. */
  type Owner = {
    see: string
    place: string
    onaccess: (see: string, place: string) => Promise<string | null> // resolves to a refusal
    onpeople: () => Promise<Person[]>
    onrole: (pseudo: string, role: Role | '') => Promise<string | null> // resolves to a refusal
  }
  const { now, onreports, ondismiss, onjump, onselect, onban, onwelcome, owner }: Props = $props()

  let modal: { open: () => void; close: () => void }
  let tab = $state('reports')
  // Here rather than in their tab: each opening reloads them, and the tab's name counts them.
  let reports = $state<Report[]>([])
  let reportStatus = $state('')

  export function open() {
    reports = []
    tab = 'reports'
    reportStatus = ''
    modal.open()
    void load()
  }

  async function load() {
    try {
      reports = await onreports()
    } catch {
      reportStatus = LATER
    }
  }

  async function dismiss(report: Report) {
    try {
      await ondismiss(report.id)
      reports = reports.filter((other) => other.id !== report.id)
      reportStatus = 'Signalement classé'
    } catch {
      reportStatus = LATER
    }
  }

  /** Closes the dialog, then acts on the board. */
  function onboard(action: () => void) {
    modal.close()
    action()
  }
</script>

<Modal bind:this={modal} title="Modération">
  <!-- Same size on every tab: the dialog does not jump when switching. The panels share one grid cell, the hidden
       ones still taking room (see the style), so the tallest sets the height. -->
  <Tabs.Root class="admin-tabs grid w-[min(420px,100%)] grid-rows-[auto_1fr]" bind:value={tab}>
    <Tabs.List aria-label="Parties de la modération">
      <Tabs.Trigger value="reports">
        {reports.length ? `Signalements (${String(reports.length)})` : 'Signalements'}
      </Tabs.Trigger>
      <Tabs.Trigger value="board">Toile</Tabs.Trigger>
      <Tabs.Trigger value="players">Personnes</Tabs.Trigger>
    </Tabs.List>
    <!-- However many reports: they scroll inside, the dialog keeps its height. -->
    <Tabs.Content value="reports" class="col-start-1 row-start-2 overflow-y-auto contain-[size]">
      <AdminReports
        {reports}
        status={reportStatus}
        {now}
        onjump={(report: Report) => {
          onboard(() => onjump(report.x, report.y))
        }}
        ondismiss={(report: Report) => void dismiss(report)}
      />
    </Tabs.Content>
    <Tabs.Content value="board" class="col-start-1 row-start-2">
      <AdminBoard
        onselect={() => {
          onboard(onselect)
        }}
        {onwelcome}
      />
      {#if owner}
        <h3>Accès</h3>
        <AdminAccess see={owner.see} place={owner.place} onsave={owner.onaccess} />
      {/if}
    </Tabs.Content>
    <Tabs.Content value="players" class="col-start-1 row-start-2">
      <AdminPlayers {onban} />
      {#if owner}
        <h3>Rôles</h3>
        <AdminPeople onload={owner.onpeople} onrole={owner.onrole} />
      {/if}
    </Tabs.Content>
  </Tabs.Root>
</Modal>

<style>
  /* In the base layer: an !important there (Tailwind's [hidden] { display: none }) beats any unlayered one. */
  @layer base {
    :global(.admin-tabs [role='tabpanel'][hidden]) {
      display: block !important;
      visibility: hidden;
    }
    /* Buttons transition everything, visibility too: they would linger a moment on the next tab. */
    :global(.admin-tabs [role='tabpanel'][hidden] *) {
      transition: none !important;
    }
  }
</style>
