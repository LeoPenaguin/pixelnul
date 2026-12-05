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
    fetchConfig,
    fetchMe,
    fetchPixelInfo,
    fetchReports,
    savePseudo,
    sendReport,
    setBanned,
    signOut,
    type Config,
    type PixelInfo,
    type User,
  } from './lib/api'
  import { colorName } from './lib/colors'
  import { plural } from './lib/format'
  import { downloadBoard } from './lib/download'
  import type { Point, Rect } from './lib/engine/camera'
  import { World, type Box } from './lib/engine/world'
  import { shortcut, type Action } from './lib/keyboard'
  import { Live } from './lib/live'
  import { quotaAt } from './lib/quota'
  import { loadSettings, saveSettings } from './lib/settings'
  import welcomeUrl from './assets/welcome.png' // tools/pixeltext.py, see docs/04-features.md
  import { fillZones, layPicture, readImage, type Picture } from './lib/stamp'
  import { unscale } from './lib/unscale'
  import {
    loadTemplate,
    pixelate,
    onBoard,
    saveTemplate,
    shareTemplate,
    sharedPlace,
    templateColor,
    type Template,
    type TemplateChange,
  } from './lib/template'

  const RETRY_MS = 2000 // server unreachable on load: retry
  // A failure shorter than this (a retry that works, a connection dropped while the phone was asleep) shows no error.
  const DOWN_DELAY_MS = 3000
  const INFO_DELAY_MS = 200 // a pixel's history loads after a short pause on it
  const TEMPLATE_WIDTH = 100 // board pixels: a new template's width at most (a photo is thousands wide)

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

  let cfg = $state<Config>()
  let user = $state<User | null>(null) // signed-in user (sign-in on only)
  let paletteOpen = $state(false)
  let settings = $state(loadSettings())
  let hover = $state<Point | null>(null) // targeted pixel (mouse or keyboard cursor)
  let center = $state<Point>({ x: 0, y: 0 }) // pixel at the view centre
  let info = $state<PixelInfo | null>(null)
  let quota = $state({ n: Infinity, at: 0 }) // the server is authoritative ("q" message)
  let now = $state(Date.now())
  let lost = $state(0) // when the live connection dropped after loading; 0: connected (or not yet)
  let down = $state(0) // when the server became unreachable on load (retried every RETRY_MS); 0: reachable
  let message = $state('') // screen reader announcement
  let selection = $state<{ rects: Rect[]; corner: Point | null } | null>(null) // moderation: zones to paint over
  // The player's template, and the image it was made from: resizing starts from it (after a reload, from the template).
  let template = $state.raw<(Template & { source: Picture }) | null>(null)
  let templateOpen = $state(false)
  let dragged = $state.raw<Box | null>(null) // the template while dragged on the board: its bar follows
  let half = { w: 0, h: 0 } // half the world's size, once the configuration loads

  let colors: string[] = [] // flattened palette, filled when the configuration loads
  const limits = $derived(cfg?.quota.refillMs ? cfg.quota : null)
  const shownInfo = $derived(info && isHovered(info) ? info : null)
  const shownColor = $derived(shownInfo ? colors[shownInfo.c] : null)
  const wanted = $derived(template && templateColor(template, hover ?? center))
  const providers = $derived(cfg?.auth ?? []) // sign-in services; none: anyone paints
  const auth = $derived(providers.length > 0)
  const needsAccount = $derived(auth && !user?.pseudo) // sign-in on: painting needs a pseudo
  const canPaint = $derived(
    !lost && !needsAccount && !user?.banned && (!limits || quotaAt(limits, quota, now).available >= 1),
  )
  $effect(() => {
    saveSettings($state.snapshot(settings))
  })
  $effect(() => {
    const on = settings.grid // read first, as below
    world?.setGrid(on)
  })
  $effect(() => {
    const t = template // read first, as above
    world?.setTemplate(t && !t.hidden ? t : null)
  })
  $effect(() => {
    const v = canPaint // read first: `world?.` would skip it, and the effect would never re-run
    world?.setCanPaint(v)
  })

  /** Is p the currently targeted pixel? */
  function isHovered(p: Point) {
    return hover !== null && hover.x === p.x && hover.y === p.y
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
    if (user?.banned) {
      announce('Ton compte est banni : tu ne peux plus poser de pixels')
      return
    }
    if (!live?.open) {
      announce('Hors ligne, pixel non posé')
      return
    }
    if (limits) {
      now = Date.now()
      const q = quotaAt(limits, quota, now)
      if (q.available < 1) {
        announce(`Plus de pixel disponible, prochain dans ${String(q.nextIn)} secondes`)
        return
      }
      quota = { n: q.tokens - 1, at: now } // optimistic, corrected by the server's answer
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
    user.pseudo = pseudo
    live?.reconnect() // the server reads the account when the connection opens
    announce(first ? `Bienvenue ${pseudo}, tu peux poser des pixels` : `Pseudo changé en ${pseudo}`)
    if (first) setTimeout(() => welcome.open(pseudo)) // once the account dialog has closed
    return null
  }

  /** Signs out, or deletes the account: either way, back to watching. */
  async function leave(action: () => Promise<void>, done: string) {
    try {
      await action()
      user = null
      live?.reconnect()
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

  /** Moderation: lays the welcome image (the cat and « Salut ! ») back on 0, 0, where the view opens. */
  async function layWelcome() {
    const img = await readImage(await (await fetch(welcomeUrl)).blob())
    const refusal = await layPicture(img, 0, 0, half, colors)
    if (!refusal) world?.jumpTo(0, 0)
    return refusal
  }

  /** Every change goes through here: the template stays on the board (arrows, typed position, resizing, shared file). */
  function setTemplate(t: (Template & { source: Picture }) | null) {
    template = t && { ...t, ...onBoard(t.x, t.y, t.picture.width, t.picture.height, half.w, half.h) }
    saveTemplate(template)
  }

  /** A new template, from any image: in palette colours, centred on the view, to be placed. Blown-up pixel art is
   *  brought back to its own pixels and kept at that size (up to the board's width); anything else is sized down. */
  async function importTemplate(file: File) {
    let image
    try {
      image = await readImage(file)
    } catch {
      return 'Image illisible'
    }
    const unscaled = unscale(image)
    const source = unscaled ?? image
    const shared = sharedPlace(file.name) // shared by another player: laid where they laid it
    const width = shared?.width ?? Math.min(source.width, unscaled ? 2 * half.w : TEMPLATE_WIDTH)
    const picture = pixelate(source, Math.min(width, 2 * half.w), colors)
    const { x, y } = shared ?? { x: center.x - (picture.width >> 1), y: center.y - (picture.height >> 1) }
    setTemplate({ source, picture, x, y, placing: true, hidden: false })
    const size = `${String(picture.width)} × ${String(picture.height)}`
    announce(
      shared
        ? `Modèle partagé placé en ${String(x)}, ${String(y)}`
        : unscaled
          ? `Pixel art de ${size} pixels détecté : place-le sur la toile`
          : 'Modèle ajouté : place-le sur la toile',
    )
    return null
  }

  function changeTemplate({ width, ...change }: TemplateChange) {
    const t = template as Template & { source: Picture } // the bar only changes the template it shows
    const resized = width && width !== t.picture.width
    const picture = resized ? pixelate(t.source, Math.min(width, 2 * half.w), colors) : t.picture
    setTemplate({ ...t, ...change, picture })
    if (resized) announce(`Modèle de ${String(picture.width)} × ${String(picture.height)} pixels`)
    if (change.placing === false) announce(`Modèle posé en ${String(t.x)}, ${String(t.y)}`)
  }

  /** Opens the template bar: with a template, shown, back to being placed by hand, and brought into view. */
  function openTemplate() {
    templateOpen = true
    if (!template) return
    setTemplate({ ...template, placing: true, hidden: false })
    const { x, y, picture } = template
    // Wherever it is on the board, it comes into view, between the bar (once drawn) and the bottom toolbar.
    void tick().then(() => {
      const [bar] = document.querySelectorAll<HTMLElement>('.bar') // its layout box: it is still dropping in
      const [bottomBar] = document.querySelectorAll<HTMLElement>('.toolbar')
      const top = bar.offsetTop + bar.offsetHeight
      const bottom = innerHeight - bottomBar.getBoundingClientRect().top // fixed to the bottom: offsetTop says 0
      world?.showBox({ x, y, w: picture.width, h: picture.height }, top, bottom)
    })
  }

  /** Closes the template bar (the cross, Escape, Enter, a click off the template): changes apply as they are made, it
   *  only lays the template where it is. */
  function closeTemplate() {
    if (template?.placing) changeTemplate({ placing: false })
    templateOpen = false
  }

  /** « Supprimer »: no template, the bar offers to pick another image. */
  function removeTemplate() {
    setTemplate(null) // the bar stays, back to picking an image
    announce('Modèle supprimé')
  }

  /** The eye (or M): hides or shows the laid template; not while it is being edited. */
  function toggleTemplate() {
    if (!template || templateOpen) return
    setTemplate({ ...template, hidden: !template.hidden })
    announce(template.hidden ? 'Modèle masqué' : 'Modèle affiché')
  }

  /** Placing: the arrows move the template instead of the cursor. */
  function nudgeTemplate(t: Template, dx: number, dy: number) {
    changeTemplate({ x: t.x + dx, y: t.y + dy })
    const { x, y } = template as Template // where it went: the board's edge stops it
    announce(`Modèle en ${String(x)}, ${String(y)}`)
  }

  /** The flag: the next click on the board picks the drawing to report; again: gives up. */
  function toggleAiming() {
    aiming = !aiming
    if (!aiming) return
    announce('Cliquer sur le dessin à signaler')
    canvas.focus()
  }

  function report(p: Point) {
    aiming = false
    reportDialog?.open(p)
  }

  function run(a: Action) {
    switch (a.type) {
      case 'move':
        if (template?.placing) nudgeTemplate(template, a.dx, a.dy)
        else moveCursor(a.dx, a.dy)
        break
      case 'place':
        if (template?.placing)
          closeTemplate() // lays it, like a click off it
        else if (!world?.hover)
          moveCursor(0, 0) // first press: shows the cursor
        else if (selection) world.mark(world.hover)
        else if (aiming) report(world.hover)
        else place(world.hover.x, world.hover.y)
        break
      case 'zoomIn':
        world?.zoomBy(1.5)
        break
      case 'zoomOut':
        world?.zoomBy(1 / 1.5)
        break
      case 'recenter':
        world?.recenter()
        break
      case 'grid':
        settings.grid = !settings.grid
        break
      case 'night':
        settings.night = !settings.night
        break
      case 'palette':
        void toolbar?.toggle()
        break
      case 'template':
        if (template || templateOpen) toggleTemplate()
        else openTemplate() // no template yet: M opens the tool to pick one
        break
      case 'help':
        help.open()
        break
      case 'escape':
        toolbar?.close()
        if (world?.corner)
          world.setRects(world.rects) // drops the pending corner
        else if (selection) stopSelecting()
        else {
          aiming = false
          closeTemplate()
        }
        break
    }
  }

  function keydown(e: KeyboardEvent) {
    // Typing coordinates, key already handled (palette) or a dialog open (it handles Escape): leave it.
    if (e.target instanceof HTMLInputElement || e.defaultPrevented || document.querySelector('[role=dialog]')) return
    const a = shortcut(e, e.target === canvas || e.target === document.body)
    if (!a) return
    e.preventDefault()
    // The arrows move the board's cursor from anywhere: the board takes the focus, so Enter then paints instead of
    // pressing the button clicked last.
    if (a.type === 'move') canvas.focus()
    run(a)
  }

  async function init() {
    try {
      // /api/me answers null when signed out, or when sign-in is off.
      const [conf, me] = await Promise.all([fetchConfig(), fetchMe()])
      down = 0
      cfg = conf
      colors = conf.palette.flat()
      half = { w: conf.worldWidth / 2, h: conf.worldHeight / 2 }
      quota = { n: conf.quota.burst, at: Date.now() }
      user = me
      if (me && !me.pseudo) setTimeout(() => accountDialog.open()) // first sign-in: choose a pseudo
      const w = new World(canvas, conf)
      w.setGrid(settings.grid)
      world = w
      w.onHover = (p) => {
        hover = p
        loadInfo()
      }
      w.onPlace = (x, y) => {
        paletteOpen = false // a click on the board closes the palette
        if (aiming) report({ x, y })
        else if (template?.placing)
          closeTemplate() // a click off it lays it, like leaving a selection
        else place(x, y)
      }
      w.onSelect = () => {
        if (selection) selection = { rects: w.rects, corner: w.corner }
      }
      w.onView = (p) => {
        if (p.x !== center.x || p.y !== center.y) center = p
      }
      w.onTemplateChange = (x, y, width) => {
        changeTemplate({ x, y, width })
      }
      w.onTemplateDrag = (box) => (dragged = box)
      w.setMinimap(minimap)
      void loadTemplate(colors).then((t) => {
        if (!t) return
        template = { ...t, placing: false, source: t.picture } // left while placing: laid where it was
      })
      live = new Live({
        onOpen: () => {
          lost = 0
          w.reload() // pixels may have been missed while disconnected
        },
        onClose: () => (lost ||= Date.now()), // kept across retries: the time of the first one
        onPixel: (x, y, c) => {
          w.setPixel(x, y, c)
          if (isHovered({ x, y })) loadInfo() // the targeted pixel just changed
        },
        onQuota: (n) => (quota = { n, at: Date.now() }),
      })
      live.connect()
    } catch {
      down ||= Date.now()
      setTimeout(() => void init(), RETRY_MS)
    }
  }

  /** Safari pinches the whole page whatever touch-action says: only the board zooms (it handles its own pinch). */
  function gesturestart(e: Event) {
    if (e.target !== canvas) e.preventDefault()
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
<canvas class="panel minimap" bind:this={minimap} hidden={!cfg} aria-hidden="true"></canvas>
<HelpDialog bind:this={help} />
<AboutDialog bind:this={about} onwelcome={() => welcome.open(user?.pseudo ?? '')} />
<AccountDialog
  bind:this={accountDialog}
  {user}
  {providers}
  onsave={choosePseudo}
  onsignout={() => leave(signOut, 'Déconnecté')}
  ondelete={() => leave(deleteAccount, 'Compte supprimé')}
/>

<WelcomeDialog bind:this={welcome} />

<!-- Server unreachable on load, or the live connection dropped later: same screen, both retry on their own. Only
     once it lasts: until then, and while the page loads, a plain loading notice. -->
{#if (down || lost) && now - (down || lost) >= DOWN_DELAY_MS}
  <ServerDown />
{:else if !cfg}
  <p class="panel loading" role="status">Chargement…</p>
{/if}

<!-- Top-left column: the site panel, then the pixel panel (once loaded) which grows on its own. -->
<div class="top-left">
  <SitePanel
    onabout={() => about.open()}
    onstats={() => void statsDialog?.open()}
    {auth}
    {user}
    onaccount={() => accountDialog.open()}
    onadmin={() => adminDialog?.open()}
  />
  {#if cfg}
    <PixelPanel position={hover ?? center} info={shownInfo} color={shownColor} {now} {wanted} />
  {/if}
</div>

<!-- Controls only once the board is loaded: before that they would do nothing. -->
{#if cfg}
  {@const conf = cfg}
  <StatsDialog
    bind:this={statsDialog}
    colors={conf.palette.flat()}
    onjump={(x: number, y: number) => world?.jumpTo(x, y)}
  />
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
    />
    {#if selection}
      {@const sel = selection}
      <SelectionBar
        rects={sel.rects}
        corner={sel.corner}
        colorName={colorName(conf.palette.flat()[settings.color])}
        onfill={() => fillZones(sel.rects, settings.color, (left) => world?.setRects(left))}
        onerase={() => fillZones(sel.rects, 0, (left) => world?.setRects(left))}
        onclear={() => world?.setRects([])}
        ondone={stopSelecting}
      />
    {/if}
  {/if}
  {#if templateOpen}
    <TemplateBar
      {template}
      {dragged}
      onimport={importTemplate}
      onresize={(width: number) => {
        changeTemplate({ width })
      }}
      onmove={(x: number, y: number) => {
        changeTemplate({ x, y })
      }}
      onshare={async () => {
        const said = await shareTemplate(template as Template, location.origin)
        if (said) announce(said)
      }}
      onremove={removeTemplate}
      onclose={closeTemplate}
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
    width={conf.worldWidth}
    height={conf.worldHeight}
    ondownload={(scale: number) => downloadBoard(conf, scale)}
  />
  <NavControls
    onzoomin={() => world?.zoomBy(1.5)}
    onzoomout={() => world?.zoomBy(1 / 1.5)}
    onrecenter={() => world?.recenter()}
    grid={settings.grid}
    ongrid={() => (settings.grid = !settings.grid)}
    night={settings.night}
    onnight={() => (settings.night = !settings.night)}
    ondownload={() => downloadDialog?.open()}
    onhelp={() => help.open()}
    onreport={auth ? toggleAiming : undefined}
    {aiming}
    onbug={auth ? () => reportDialog?.open(center, true) : undefined}
  />
  <Toolbar
    bind:this={toolbar}
    rows={cfg.palette}
    bind:color={settings.color}
    bind:open={paletteOpen}
    quota={needsAccount ? null : limits}
    snapshot={quota}
    {now}
    template={templateOpen}
    ontemplate={() => {
      if (templateOpen) closeTemplate()
      else openTemplate()
    }}
    hidden={template?.hidden}
    onhide={template ? toggleTemplate : undefined}
    follow={settings.follow}
    onfollow={template
      ? () => {
          settings.follow = !settings.follow
          announce(settings.follow ? 'Un clic pose la couleur du modèle' : 'Un clic pose la couleur choisie')
        }
      : undefined}
  />
{/if}

<style>
  .world {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
    touch-action: none;
  }
  /* Night: the board only, dimmed rather than recoloured. Index 0 is both "never painted" and "painted white", so
     darkening it alone would also darken every white drawing; dimming keeps the drawings as they are, softer. */
  .night {
    filter: brightness(0.55);
  }
  .world:focus-visible {
    outline: var(--stroke) solid var(--focus);
    outline-offset: -3px;
  }
  .top-left {
    position: fixed;
    top: 12px;
    left: 12px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .loading {
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    padding: 12px 16px;
  }
  .minimap {
    top: 12px;
    right: 12px;
    width: 160px;
    height: 160px;
    cursor: pointer;
    touch-action: none;
  }
  /* Small touch screens: the board is already small, the minimap would only cover it (pinch and drag instead). */
  @media (pointer: coarse) and (max-width: 640px) {
    .minimap {
      display: none;
    }
  }
  @media (max-width: 480px) {
    /* Below the top-left column, which takes most of the width. */
    .minimap {
      top: 160px;
      width: 96px;
      height: 96px;
    }
  }
</style>
