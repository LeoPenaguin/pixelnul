<!-- Application: wires the board engine, the real-time connection, the keyboard and the panels. -->
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import AboutDialog from './components/AboutDialog.svelte'
  import AccountDialog from './components/AccountDialog.svelte'
  import AdminDialog from './components/admin/AdminDialog.svelte'
  import DownloadDialog from './components/DownloadDialog.svelte'
  import HelpDialog from './components/HelpDialog.svelte'
  import PixelPanel from './components/PixelPanel.svelte'
  import NavControls from './components/NavControls.svelte'
  import ReportBar from './components/report/ReportBar.svelte'
  import ReportDialog from './components/report/ReportDialog.svelte'
  import SelectionBar from './components/admin/SelectionBar.svelte'
  import ServerDown from './components/ServerDown.svelte'
  import SitePanel from './components/SitePanel.svelte'
  import StatsDialog from './components/StatsDialog.svelte'
  import TemplateBar from './components/paint/TemplateBar.svelte'
  import Toolbar from './components/paint/Toolbar.svelte'
  import WelcomeDialog from './components/welcome/WelcomeDialog.svelte'
  import {
    deleteAccount,
    dismissReport,
    fetchPeople,
    fetchPixelInfo,
    fetchReports,
    savePseudo,
    sendReport,
    setBanned,
    setRole,
    signOut,
    type PixelInfo,
  } from './lib/api'
  import { colorName } from './lib/colors'
  import { plural } from './lib/format'
  import { downloadBoard } from './lib/download'
  import type { Box, Point, Rect } from './lib/engine/camera'
  import { World } from './lib/engine/world'
  import { shortcut, type Action } from './lib/keyboard'
  import { Live } from './lib/live'
  import { quotaAt } from './lib/quota'
  import { loadSettings, saveSettings } from './lib/settings'
  import welcomeUrl from './assets/welcome.png' // tools/pixeltext.py, see docs/04-features.md
  import { readImage } from './lib/picture'
  import { fillZones, layPicture } from './lib/stamp'
  import { templateColor } from './lib/template'
  import { TemplateTool } from './templateTool.svelte'
  import { Session } from './session.svelte'
  import Refused from './components/Refused.svelte'

  const RETRY_MS = 2000 // server unreachable on load: retry
  // A failure shorter than this (a retry that works, a connection dropped while the phone was asleep) shows no error.
  const DOWN_DELAY_MS = 3000
  const INFO_DELAY_MS = 200 // a pixel's history loads after a short pause on it
  const ZOOM_STEP = 1.5 // per press of a zoom button or key

  let canvas: HTMLCanvasElement
  let minimap: HTMLCanvasElement
  // Methods exposed by the components (bind:this).
  let toolbar = $state<{ toggle: () => Promise<void>; close: () => void }>()
  let help: { open: () => void }
  let about: { open: () => void }
  let accountDialog: { open: () => void }
  let welcome: { open: (pseudo: string) => void }
  let adminDialog = $state<{ open: () => void }>()
  let reportDialog = $state<{ open: (p: Point, bug?: boolean) => void }>()
  let aiming = $state(false) // reporting: the next click on the board picks the drawing
  let downloadDialog = $state<{ open: () => void }>()
  let statsDialog = $state<{ open: () => Promise<void> }>()
  let world: World | undefined
  let live: Live | undefined

  const session = new Session()
  const config = $derived(session.config)
  const user = $derived(session.user) // signed-in user (sign-in on only), as the board sees them
  let paletteOpen = $state(false)
  let settings = $state(loadSettings())
  let hover = $state<Point | null>(null) // targeted pixel (mouse or keyboard cursor)
  let center = $state<Point>({ x: 0, y: 0 }) // pixel at the view centre
  let info = $state<PixelInfo | null>(null)
  let quota = $state({ n: Infinity, at: 0 }) // the server is authoritative ("q" message); Infinity: not told yet
  let now = $state(Date.now())
  let lost = $state(0) // when the live connection dropped after loading; 0: connected (or not yet)
  let down = $state(0) // when the server became unreachable on load (retried every RETRY_MS); 0: reachable
  let message = $state('') // screen reader announcement
  let selection = $state<{ rects: Rect[]; corner: Point | null } | null>(null) // moderation: zones to paint over
  const tool = new TemplateTool({
    half: () => half,
    colors: () => colors,
    center: () => center,
    announce,
    reveal: revealBox,
  })
  const template = $derived(tool.template)
  let half: Point = { x: 0, y: 0 } // half the world's size, once the configuration loads

  let colors = $state.raw<string[]>([]) // flattened palette, filled when the configuration loads
  const limits = $derived(config?.quota.refillMs ? config.quota : null)
  const shownInfo = $derived(info && isHovered(info) ? info : null)
  const shownColor = $derived(shownInfo ? colors[shownInfo.c] : null)
  const wanted = $derived(template && templateColor(template, hover ?? center))
  const shown = $derived(config !== undefined && !session.refused) // signed out of a private board: hidden
  const auth = $derived(session.providers.length > 0) // sign-in services; none: anyone paints
  const needsAccount = $derived(session.needsAccount) // sign-in on: painting needs a pseudo
  const canPaint = $derived(
    !lost && !needsAccount && !session.blocked && (!limits || quotaAt(limits, quota, now).available >= 1),
  )
  $effect(() => {
    saveSettings($state.snapshot(settings))
  })
  $effect(() => {
    const on = settings.grid // read first, as below
    world?.setGrid(on)
  })
  $effect(() => {
    const current = template // read first, as above
    world?.setTemplate(current && !current.hidden ? current : null)
  })
  $effect(() => {
    const paintable = canPaint // read first: `world?.` would skip it, and the effect would never re-run
    world?.setCanPaint(paintable)
  })

  /** Is this the currently targeted pixel? */
  function isHovered(point: Point) {
    return hover !== null && hover.x === point.x && hover.y === point.y
  }

  function announce(text: string) {
    message = ''
    setTimeout(() => (message = text), 50) // clear then fill: an identical announcement is read again
  }

  // History of the targeted pixel, loaded after a short pause. `speak`: announce it (keyboard cursor).
  let infoTimer: ReturnType<typeof setTimeout> | undefined
  function loadInfo(speak = false) {
    clearTimeout(infoTimer)
    infoTimer = setTimeout(() => void showInfo(speak), INFO_DELAY_MS)
  }

  async function showInfo(speak: boolean) {
    if (!hover) return
    try {
      const i = await fetchPixelInfo(hover.x, hover.y)
      info = i
      if (!speak || !isHovered(i)) return
      const changes = i.changes ? `, ${plural(i.changes, 'changement')}` : ''
      const by = i.by ? `, par ${i.by}` : ''
      const want = template && templateColor(template, i)
      const model = want ? `, modèle : ${colorName(want)}` : ''
      announce(`${String(i.x)}, ${String(i.y)} : ${colorName(colors[i.c])}${changes}${by}${model}`)
    } catch {
      // harmless: the info comes back on the next hover
    }
  }

  function place(x: number, y: number) {
    if (needsAccount) {
      accountDialog.open() // explains how to start: sign in, or choose a pseudo
      return
    }
    if (session.blocked) {
      announce(session.blocked)
      return
    }
    if (!live?.open) {
      announce('Hors ligne, pixel non posé')
      return
    }
    if (limits) {
      now = Date.now()
      const current = quotaAt(limits, quota, now)
      if (current.available < 1) {
        announce(`Plus de pixel disponible, prochain dans ${String(current.nextIn)} secondes`)
        return
      }
      quota = { n: current.tokens - 1, at: now } // optimistic, corrected by the server's answer
    }
    // Following the template: its colour where it covers the pixel (always a palette colour), the picked one elsewhere.
    const want = settings.follow && template ? templateColor(template, { x, y }) : null
    const c = want ? colors.indexOf(want) : settings.color
    live.send(x, y, c)
    announce(`${colorName(colors[c])} posé en ${String(x)}, ${String(y)}${want ? ' (modèle)' : ''}`)
  }

  function moveCursor(dx: number, dy: number) {
    if (!world) return
    const from = world.hover ?? { x: Math.floor(world.cam.x), y: Math.floor(world.cam.y) } // the camera, not `center`: that one waits for the next frame
    hover = world.setCursor(from.x + dx, from.y + dy)
    loadInfo(true)
  }

  async function choosePseudo(pseudo: string) {
    const refusal = await savePseudo(pseudo)
    if (refusal || !user) return refusal
    const first = !user.pseudo
    session.named(pseudo)
    live?.reconnect() // the server reads the account when the connection opens
    announce(first ? `Bienvenue ${pseudo}, tu peux poser des pixels` : `Pseudo changé en ${pseudo}`)
    if (first) setTimeout(() => welcome.open(pseudo)) // once the account dialog has closed
    return null
  }

  /** Signs out, or deletes the account: either way, back to watching. */
  async function leave(action: () => Promise<void>, done: string) {
    try {
      await action()
      await session.leave()
      if (session.refused)
        live?.close() // the board can no longer be seen: Refused says why
      else live?.reconnect()
      announce(done)
    } catch {
      announce('Impossible pour le moment, réessaie')
    }
  }

  /** Moderation: clicks and drags on the board draw zones until `stopSelecting`. */
  function startSelecting() {
    world?.setSelecting(true)
    selection = { rects: [], corner: null }
    setTimeout(() => canvas.focus()) // after the dialog gives the focus back: the arrows move the cursor
  }

  function stopSelecting() {
    selection = null // first: the engine's last onSelect must not bring it back
    world?.setSelecting(false)
  }

  /** Moderation: paints the zones over in colour c, dropping each one from the board once filled. */
  function fillSelection(rects: Rect[], c: number) {
    return fillZones(rects, c, (left) => world?.setRects(left))
  }

  /** Moderation: lays the welcome image (the cat and « Salut ! ») back on 0, 0, where the view opens. */
  async function layWelcome() {
    const image = await readImage(await (await fetch(welcomeUrl)).blob())
    const refusal = await layPicture(image, { x: 0, y: 0 }, half, colors)
    if (!refusal) world?.jumpTo(0, 0)
    return refusal
  }

  /** Brings a box into view, between the template bar (once drawn) and the bottom toolbar. */
  function revealBox(box: Box) {
    void tick().then(() => {
      const [bar] = document.querySelectorAll<HTMLElement>('.bar') // its layout box: it is still dropping in
      const [bottomBar] = document.querySelectorAll<HTMLElement>('.toolbar')
      const top = bar.offsetTop + bar.offsetHeight
      const bottom = innerHeight - bottomBar.getBoundingClientRect().top // fixed to the bottom: offsetTop says 0
      world?.showBox(box, top, bottom)
    })
  }

  /** The flag: the next click on the board picks the drawing to report; again: gives up. */
  function toggleAiming() {
    aiming = !aiming
    if (!aiming) return
    announce('Cliquer sur le dessin à signaler')
    canvas.focus()
  }

  function report(point: Point) {
    aiming = false
    reportDialog?.open(point)
  }

  /** What each shortcut does (the navigation buttons go through here too). */
  const ACTIONS: Record<Exclude<Action['type'], 'move'>, () => void> = {
    place: press,
    zoomIn: () => world?.zoomBy(ZOOM_STEP),
    zoomOut: () => world?.zoomBy(1 / ZOOM_STEP),
    recenter: () => world?.recenter(),
    grid: () => (settings.grid = !settings.grid),
    night: () => (settings.night = !settings.night),
    palette: () => void toolbar?.toggle(),
    template: () => tool.key(),
    help: () => help.open(),
    escape,
  }

  function run(action: Action) {
    if (action.type !== 'move') ACTIONS[action.type]()
    else if (template?.placing) tool.nudge(action.dx, action.dy)
    else moveCursor(action.dx, action.dy)
  }

  /** Enter or Space on the board. */
  function press() {
    if (template?.placing)
      tool.close() // lays it, like a click off it
    else if (!world?.hover)
      moveCursor(0, 0) // first press: shows the cursor
    else if (selection) world.mark(world.hover)
    else if (aiming) report(world.hover)
    else place(world.hover.x, world.hover.y)
  }

  /** Escape: undoes the innermost thing going on. */
  function escape() {
    toolbar?.close()
    if (world?.corner)
      world.setRects(world.rects) // drops the pending corner
    else if (selection) stopSelecting()
    else {
      aiming = false
      tool.close()
    }
  }

  function keydown(event: KeyboardEvent) {
    // Typing coordinates, key already handled (palette) or a dialog open (it handles Escape): leave it.
    if (event.target instanceof HTMLInputElement || event.defaultPrevented || document.querySelector('[role=dialog]'))
      return
    const action = shortcut(event, event.target === canvas || event.target === document.body)
    if (!action) return
    event.preventDefault()
    // The arrows move the board's cursor from anywhere: the board takes the focus, so Enter then paints instead of
    // pressing the button clicked last.
    if (action.type === 'move') canvas.focus()
    run(action)
  }

  async function init() {
    try {
      const loadedConfig = await session.load()
      down = 0
      if (!loadedConfig) return // the board cannot be seen: Refused says why
      colors = loadedConfig.palette.flat()
      half = { x: loadedConfig.worldWidth / 2, y: loadedConfig.worldHeight / 2 }
      if (session.me && needsAccount) setTimeout(() => accountDialog.open()) // first visit signed in: choose a pseudo
      const newWorld = new World(canvas, loadedConfig)
      newWorld.setGrid(settings.grid)
      newWorld.setCanPaint(canPaint) // the effect below ran while the board loaded, before the engine existed
      world = newWorld
      newWorld.onHover = (point) => {
        hover = point
        loadInfo()
      }
      newWorld.onPlace = (x, y) => {
        paletteOpen = false // a click on the board closes the palette
        if (aiming) report({ x, y })
        else if (template?.placing)
          tool.close() // a click off it lays it, like leaving a selection
        else place(x, y)
      }
      newWorld.onSelect = () => {
        if (selection) selection = { rects: newWorld.rects, corner: newWorld.corner }
      }
      newWorld.onView = (point) => {
        if (point.x !== center.x || point.y !== center.y) center = point
      }
      newWorld.onTemplateChange = (x, y, width) => {
        tool.change({ x, y, width })
      }
      newWorld.onTemplateDrag = (box) => (tool.dragged = box)
      newWorld.setMinimap(minimap)
      void tool.load()
      live = new Live({
        onOpen: () => {
          lost = 0
          newWorld.reload() // pixels placed before the connection, or during a drop, may have been missed
        },
        onClose: () => (lost ||= Date.now()), // kept across retries: the time of the first one
        onPixel: (x, y, c) => {
          newWorld.setPixel(x, y, c)
          if (isHovered({ x, y })) loadInfo() // the targeted pixel just changed
        },
        onQuota: (tokens) => (quota = { n: tokens, at: Date.now() }),
      })
      live.connect()
    } catch {
      down ||= Date.now()
      setTimeout(() => void init(), RETRY_MS)
    }
  }

  /** Safari pinches the whole page whatever touch-action says: only the board zooms (it handles its own pinch). */
  function gesturestart(event: Event) {
    if (event.target !== canvas) event.preventDefault()
  }

  onMount(() => {
    document.addEventListener('gesturestart', gesturestart)
    const clock = setInterval(() => (now = Date.now()), 250)
    void init()
    return () => {
      document.removeEventListener('gesturestart', gesturestart)
      clearInterval(clock)
      live?.close()
    }
  })
</script>

<svelte:window onkeydown={keydown} />

<!-- The board is an interactive area driven by our shortcuts: role application so screen
     readers pass arrows, Enter and Space through. -->
<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
<canvas
  class="world"
  hidden={session.refused > 0}
  class:night={settings.night}
  bind:this={canvas}
  tabindex="0"
  role="application"
  aria-label="Toile de pixels"
  aria-describedby="board-help"
></canvas>
<p id="board-help" class="sr-only">
  Flèches pour déplacer le curseur, Maj et flèches pour aller 10 pixels plus loin, Entrée ou Espace pour poser un pixel
  de la couleur choisie. Plus et moins pour zoomer, 0 pour revenir en 0, 0, C pour les couleurs, G pour la grille, N
  pour le mode nuit, point d'interrogation pour la liste des raccourcis.
</p>
<div class="sr-only" aria-live="polite">{message}</div>

<!-- Visual duplicate of the view, mouse-only: hidden from screen readers. Always rendered so it
     is bound before the engine starts. -->
<canvas class="panel minimap" bind:this={minimap} hidden={!shown} aria-hidden="true"></canvas>
<HelpDialog bind:this={help} />
<AboutDialog bind:this={about} onwelcome={() => welcome.open(user?.pseudo ?? '')} />
<AccountDialog
  bind:this={accountDialog}
  {user}
  providers={session.providers}
  onsave={choosePseudo}
  onsignout={() => leave(signOut, 'Déconnecté')}
  ondelete={() => leave(deleteAccount, 'Compte supprimé')}
/>

<WelcomeDialog bind:this={welcome} />

<!-- Server unreachable on load, or the live connection dropped later: same screen, both retry on their own. Only
     once it lasts: until then, and while the page loads, a plain loading notice. -->
{#if (down || lost) && now - (down || lost) >= DOWN_DELAY_MS}
  <ServerDown />
{:else if session.refused}
  <Refused status={session.refused} providers={session.providers} />
{:else if !config}
  <p class="panel loading" role="status">Chargement…</p>
{/if}

<!-- Top-left column, once loaded (the account with it, so nothing changes after): the site panel, then the pixel
     panel which grows on its own. -->
<div class="top-left" hidden={session.refused > 0}>
  {#if config}
    <SitePanel
      onabout={() => about.open()}
      onstats={() => void statsDialog?.open()}
      {auth}
      {user}
      onaccount={() => accountDialog.open()}
      onadmin={() => adminDialog?.open()}
    />
    <PixelPanel position={hover ?? center} info={shownInfo} color={shownColor} {now} {wanted} />
  {/if}
</div>

<!-- Controls only once the board is loaded: before that they would do nothing. -->
{#if config && shown}
  {@const loadedConfig = config}
  <StatsDialog bind:this={statsDialog} {colors} onjump={(x: number, y: number) => world?.jumpTo(x, y)} />
  {#if user?.admin}
    <AdminDialog
      bind:this={adminDialog}
      {now}
      onreports={fetchReports}
      ondismiss={dismissReport}
      onjump={(x: number, y: number) => world?.jumpTo(x, y)}
      onselect={startSelecting}
      onban={setBanned}
      onwelcome={layWelcome}
      owner={session.owned && {
        ...session.owned,
        onaccess: session.saveAccess,
        onpeople: fetchPeople,
        onrole: setRole,
      }}
    />
    {#if selection}
      {@const zones = selection}
      <SelectionBar
        rects={zones.rects}
        corner={zones.corner}
        colorName={colorName(colors[settings.color])}
        onfill={() => fillSelection(zones.rects, settings.color)}
        onerase={() => fillSelection(zones.rects, 0)}
        onclear={() => world?.setRects([])}
        ondone={stopSelecting}
      />
    {/if}
  {/if}
  {#if tool.open}
    <TemplateBar
      {template}
      dragged={tool.dragged}
      onimport={tool.importFile}
      onresize={(width: number) => {
        tool.change({ width })
      }}
      onmove={(x: number, y: number) => {
        tool.change({ x, y })
      }}
      onshare={tool.share}
      onremove={tool.remove}
      onclose={tool.close}
    />
  {/if}
  {#if auth}
    <ReportDialog bind:this={reportDialog} onsend={sendReport} />
    {#if aiming}
      <ReportBar oncancel={() => (aiming = false)} />
    {/if}
  {/if}
  <DownloadDialog
    bind:this={downloadDialog}
    width={loadedConfig.worldWidth}
    height={loadedConfig.worldHeight}
    ondownload={(scale: number) => downloadBoard(loadedConfig, scale)}
  />
  <NavControls
    onzoomin={() => run({ type: 'zoomIn' })}
    onzoomout={() => run({ type: 'zoomOut' })}
    onrecenter={() => run({ type: 'recenter' })}
    grid={settings.grid}
    ongrid={() => run({ type: 'grid' })}
    night={settings.night}
    onnight={() => run({ type: 'night' })}
    ondownload={() => downloadDialog?.open()}
    onhelp={() => run({ type: 'help' })}
    onreport={auth ? toggleAiming : undefined}
    {aiming}
    onbug={auth ? () => reportDialog?.open(center, true) : undefined}
  />
  <Toolbar
    bind:this={toolbar}
    rows={config.palette}
    bind:color={settings.color}
    bind:open={paletteOpen}
    quota={needsAccount ? null : limits}
    snapshot={quota.n === Infinity ? null : quota}
    {now}
    template={tool.open}
    ontemplate={tool.toggleBar}
    hidden={template?.hidden}
    onhide={template ? tool.toggle : undefined}
    follow={settings.follow}
    onfollow={template
      ? () => {
          settings.follow = !settings.follow
          announce(settings.follow ? 'Un clic pose la couleur du modèle' : 'Un clic pose la couleur choisie')
        }
      : undefined}
  />
{/if}
