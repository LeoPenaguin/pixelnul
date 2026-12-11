import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import './app.css'
import App from './App.svelte'
import type { Board, PixelInfo, Report, Stats, User } from './lib/api'
import { FakeWebSocket, board as baseBoard, config as baseConfig, frames, stubFetch, stubWebSocket } from './test/fakes'

// The default colour is index 5 (black): a full row of greys is needed.
const config = {
  ...baseConfig,
  palette: [
    ['#FFFFFF', '#CDCDCD', '#9C9C9C', '#696969', '#373737', '#000000'],
    ['#E52521', '#1F5BFF'],
  ],
}

let info: Partial<PixelInfo> = {}
let configResponse: () => Response | Promise<Response>
let me: User | null = null
let hottest: Stats['hottest'] = null
let statsUp = true
let accountStatus = 204 // answer of the account actions (pseudo, sign out, delete)
let adminStatus = 204 // answer of the moderation routes
let adminCalls: { url: string; body: unknown }[] = []
let welcomePng: Blob = new Blob() // what the bundled welcome image answers
let reports: Report[] = []
let reportStatus = 204 // answer of POST /api/reports
let reportCalls: unknown[] = []
let boardChanges: Partial<Board> = {} // what differs from the public board as the account sees it

beforeEach(() => {
  localStorage.clear() // settings
  info = {}
  configResponse = () => Response.json(config)
  me = null
  accountStatus = 204
  adminStatus = 204
  adminCalls = []
  reports = []
  reportStatus = 204
  reportCalls = []
  boardChanges = {}
  hottest = { x: 40, y: -3, changes: 1, c: 2 }
  statsUp = true
  stubWebSocket()
  stubFetch({
    '/api/me/pseudo': () =>
      new Response(accountStatus === 204 ? null : 'Ce pseudo est déjà pris', { status: accountStatus }),
    '/api/me': (_, init) =>
      init?.method === 'DELETE' ? new Response(null, { status: accountStatus }) : Response.json(me),
    '/api/auth/logout': () => new Response(null, { status: accountStatus }),
    '/src/assets/welcome.png': () => new Response(welcomePng),
    '/api/boards/main/reports': (url, init) => {
      if (init?.method === 'POST') {
        reportCalls.push(JSON.parse(init.body as string))
        return new Response(null, { status: reportStatus })
      }
      if (init?.method !== 'DELETE') return Response.json(reports)
      reports = reports.filter((report) => !url.endsWith(report.id))
      return new Response(null, { status: 204 })
    },
    '/api/boards/main/fill': (url, init) => moderate(url, init),
    '/api/boards/main/ban': (url, init) => moderate(url, init),
    '/api/config': () => configResponse(),
    '/api/boards/main/chunks/': () => new Response(new Uint8Array()),
    '/api/boards/main/stats': () =>
      statsUp
        ? Response.json({
            placed: 1,
            painted: 1,
            pixels: 921_600,
            hottest,
            colors: [0, 1],
          })
        : new Response('', { status: 500 }),
    '/api/boards/main/pixels/': (url) => {
      const [x, y] = url.split('/').slice(-2).map(Number)
      return Response.json({ x, y, c: 0, changes: 0, lastChange: null, by: null, ...info })
    },
    // Last: the prefix of every route above. The user's rights follow the account, as on the public board.
    '/api/boards/main': () =>
      Response.json({
        ...baseBoard,
        access: { see: true, place: !me?.banned, admin: me?.admin ?? false, own: false },
        ...boardChanges,
      }),
  })
})

function moderate(url: string, init?: RequestInit) {
  adminCalls.push({ url, body: JSON.parse(init?.body as string) })
  return new Response(adminStatus === 404 ? 'Aucun compte avec ce pseudo\n' : null, { status: adminStatus })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const board = () => document.querySelector<HTMLCanvasElement>('canvas.world')!
// Up to 5 s: some come after slow work in CI (a picture read, a PNG written).
const announced = (text: string) =>
  vi.waitFor(
    () => {
      expect(document.querySelector('[aria-live]')?.textContent).toBe(text)
    },
    { timeout: 5000 },
  )
// The settings dialog is unmounted while closed: the grid setting is read where it is remembered.
const grid = () => (JSON.parse(localStorage.getItem('pixels:settings') ?? '{}') as { grid?: boolean }).grid ?? true
const fields = () => [...document.querySelectorAll('.coords span')].map((span) => Number(span.textContent))

/** Renders the app, waits for the configuration and opens the real-time connection. */
async function start() {
  const screen = await render(App)
  await expect.element(page.getByRole('button', { name: 'Zoomer' })).toBeVisible()
  await frames() // the panels just appeared: the pointer leaving the board for them is reported now, not mid-test
  const c = board()
  c.setPointerCapture = vi.fn()
  FakeWebSocket.last.open()
  return { screen, ws: FakeWebSocket.last }
}

const click = (x: number, y: number) => {
  for (const type of ['pointerdown', 'pointerup'])
    board().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true }))
}
const press = (key: string, init: KeyboardEventInit = {}) =>
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  )

describe('painting pixels', () => {
  test('a click paints the selected colour and closes the palette', async () => {
    const { ws } = await start()
    await page.getByRole('button', { name: /^Couleurs/ }).click()
    await page.getByRole('radio', { name: 'Rouge' }).click()
    const bounds = board().getBoundingClientRect()
    click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
    expect(ws.sent).toEqual([{ x: 0, y: 0, c: 6 }])
    await announced('Rouge posé en 0, 0')
    await expect.element(page.getByRole('radiogroup')).not.toBeInTheDocument()
  })

  test('paints with the colour picked on the last visit', async () => {
    localStorage.setItem('pixels:settings', JSON.stringify({ color: 6 }))
    const { ws } = await start()
    const bounds = board().getBoundingClientRect()
    click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
    expect(ws.sent).toEqual([{ x: 0, y: 0, c: 6 }])
  })

  test('quota exhausted, then refilled by the server', async () => {
    const { ws } = await start()
    board().dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10 }))
    click(10, 10)
    click(10, 10)
    click(10, 10) // quota of 2: refused without sending anything
    expect(ws.sent).toHaveLength(2)
    await vi.waitFor(() => {
      expect(board().style.cursor).toBe('not-allowed')
    })
    await announced('Plus de pixel disponible, prochain dans 1 secondes')
    ws.receive({ t: 'q', n: 2 })
    await vi.waitFor(() => {
      expect(board().style.cursor).not.toBe('not-allowed')
    })
    click(10, 10)
    expect(ws.sent).toHaveLength(3)
  })

  test('offline: nothing is sent, a short drop shows nothing, a lasting one is shown until reconnected', async () => {
    const { ws } = await start()
    ws.close()
    click(10, 10)
    await announced('Hors ligne, pixel non posé')
    await vi.waitFor(
      () => {
        expect(FakeWebSocket.instances).toHaveLength(2)
      },
      { timeout: 3000 }, // reconnects after 1 to 2 s
    )
    expect(page.getByRole('heading', { name: 'Petit souci technique' }).query()).toBeNull() // not yet 3 s
    FakeWebSocket.last.close() // that retry fails too: the error shows once the drop has lasted 3 s
    await expect.element(page.getByRole('heading', { name: 'Petit souci technique' }), { timeout: 3000 }).toBeVisible()
    await vi.waitFor(
      () => {
        expect(FakeWebSocket.instances).toHaveLength(3)
      },
      { timeout: 3000 },
    )
    FakeWebSocket.last.open()
    await expect.element(page.getByRole('heading', { name: 'Petit souci technique' })).not.toBeInTheDocument()
  })

  test('without a quota limit, no gauge or countdown', async () => {
    configResponse = () => Response.json({ ...config, quota: { burst: 1, refillMs: 0 } })
    const { ws } = await start()
    click(10, 10)
    click(10, 10)
    expect(ws.sent).toHaveLength(2)
    await expect.element(page.getByText(/disponible/)).not.toBeInTheDocument()
  })
})

describe('touch', () => {
  test('a pinch zooms the board, not the page around the interface', async () => {
    const { screen } = await start()
    const pinch = (element: Element) =>
      !element.dispatchEvent(new Event('gesturestart', { bubbles: true, cancelable: true }))
    expect(pinch(board())).toBe(false)
    expect(pinch(page.getByRole('button', { name: 'Zoomer', exact: true }).element())).toBe(true)
    await screen.unmount()
    expect(pinch(document.body)).toBe(false) // listener gone
  })
})

describe('accounts', () => {
  const withAuth = () => (configResponse = () => Response.json({ ...config, auth: ['google'] }))

  test('signed out: a click on the board asks to sign in, nothing is sent', async () => {
    withAuth()
    const { ws } = await start()
    click(10, 10)
    await expect.element(page.getByRole('heading', { name: 'Se connecter' })).toBeVisible()
    expect(ws.sent).toEqual([])
    await expect.element(page.getByText(/disponible/)).not.toBeInTheDocument() // no quota without an account
    board().dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10 }))
    await vi.waitFor(() => {
      expect(board().style.cursor).toBe('not-allowed')
    })
    await expect.element(page.getByRole('button', { name: 'Se connecter', exact: true })).toBeInTheDocument()
  })

  test('first sign-in: the pseudo is asked for, then painting works on a new connection', async () => {
    withAuth()
    me = { id: 'u1', pseudo: '', admin: false, banned: false, provider: 'google' }
    await start()
    await expect.element(page.getByRole('heading', { name: 'Choisis ton pseudo' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Pseudo' }).fill('Minou')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await announced('Bienvenue Minou, tu peux poser des pixels')
    await expect.element(page.getByRole('heading', { name: 'Salut Minou !' })).toBeVisible()
    expect(FakeWebSocket.instances).toHaveLength(2)
    FakeWebSocket.last.open()
    click(10, 10)
    expect(FakeWebSocket.last.sent).toHaveLength(1)
    await expect.element(page.getByRole('heading', { name: 'Petit souci technique' })).not.toBeInTheDocument()
  })

  test('a changed pseudo is not welcomed again', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'google' }
    await start()
    await page.getByRole('button', { name: /^Mon compte/ }).click()
    await page.getByRole('textbox', { name: 'Pseudo' }).fill('Matou')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await announced('Pseudo changé en Matou')
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('signed in: changes the pseudo, signs out, deletes; a failure is announced', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'google' }
    await start()
    const account = () => page.getByRole('button', { name: /^Mon compte/ })
    await account().click()
    accountStatus = 409
    await page.getByRole('textbox', { name: 'Pseudo' }).fill('Pixel')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect.element(page.getByRole('alert')).toHaveTextContent('Ce pseudo est déjà pris')
    accountStatus = 204
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await announced('Pseudo changé en Pixel')
    await expect.element(account()).toHaveTextContent('Pixel')

    accountStatus = 500
    await account().click()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await announced('Impossible pour le moment, réessaie')
    accountStatus = 204
    await account().click()
    await page.getByRole('button', { name: 'Supprimer mon compte' }).click()
    await page.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await announced('Compte supprimé')
    await expect.element(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
  })

  test('banned: nothing is sent, and it says why', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Kevin', admin: false, banned: true, provider: 'google' }
    const { ws } = await start()
    click(10, 10)
    await announced('Ton compte est banni : tu ne peux plus poser de pixels')
    expect(ws.sent).toEqual([])
    await expect.element(page.getByRole('button', { name: 'Modération' })).not.toBeInTheDocument()
  })

  test('an admin paints over zones drawn with the keyboard and the mouse, in the chosen colour', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Modo', admin: true, banned: false, provider: 'google' }
    const { ws } = await start()
    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('tab', { name: 'Toile' }).click()
    await page.getByRole('button', { name: 'Repeindre ou effacer des zones' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument() // keys go to the board again
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(board())
    })
    press('Enter') // shows the cursor on 0, 0
    press('Enter')
    await expect.element(page.getByText('Premier coin en 0, 0 : choisir le coin opposé')).toBeVisible()
    press('ArrowRight')
    press('ArrowRight')
    press('ArrowDown')
    press('Enter')
    await expect.element(page.getByText('1 zone · 6 pixels')).toBeVisible()
    press('Enter')
    press('Escape') // drops the pending corner only
    await expect.element(page.getByText('1 zone · 6 pixels')).toBeVisible()

    const bounds = board().getBoundingClientRect()
    const [cx, cy] = [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2] // pixel x = floor((sx - cx) / 6)
    const drag = (type: string, sx: number) =>
      board().dispatchEvent(new PointerEvent(type, { clientX: sx, clientY: cy + 31, pointerId: 1, bubbles: true }))
    drag('pointerdown', cx + 31)
    drag('pointermove', cx + 45)
    drag('pointerup', cx + 45)
    await expect.element(page.getByText('2 zones · 9 pixels')).toBeVisible()

    for (const [status, text] of [
      [500, 'Impossible pour le moment'],
      [400, 'Un coin est hors de la toile'],
      [413, 'Trop grand : 65 536 pixels au plus'],
    ] as const) {
      adminStatus = status
      await page.getByRole('button', { name: 'Remplir en Noir' }).click()
      await expect.element(page.getByText(text)).toBeVisible()
    }
    adminStatus = 204
    await page.getByRole('button', { name: 'Remplir en Noir' }).click()
    await expect.element(page.getByText('Zones repeintes')).toBeVisible()
    expect(adminCalls.slice(3)).toEqual([
      { url: '/api/boards/main/fill', body: { x0: 0, y0: 0, x1: 2, y1: 1, c: 5 } },
      { url: '/api/boards/main/fill', body: { x0: 5, y0: 5, x1: 7, y1: 5, c: 5 } },
    ])
    expect(ws.sent).toEqual([]) // nothing was painted on the way

    drag('pointerdown', cx + 31)
    drag('pointerup', cx + 31)
    drag('pointerdown', cx + 37)
    drag('pointerup', cx + 37)
    await expect.element(page.getByText('1 zone · 2 pixels')).toBeVisible()
    await page.getByRole('button', { name: 'Retirer les zones' }).click()
    await expect.element(page.getByText(/Glisser sur la toile/)).toBeVisible()
    drag('pointerdown', cx + 31)
    drag('pointerup', cx + 31)
    drag('pointerdown', cx + 37)
    drag('pointerup', cx + 37)
    await page.getByRole('button', { name: 'Effacer', exact: true }).click()
    await expect.element(page.getByText('Zones effacées')).toBeVisible()
    expect(adminCalls.at(-1)?.body).toMatchObject({ c: 0 }) // white: never painted
    await page.getByRole('button', { name: 'Fermer' }).click()
    await expect.element(page.getByRole('region', { name: 'Zones à repeindre' })).not.toBeInTheDocument()

    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('tab', { name: 'Toile' }).click()
    await page.getByRole('button', { name: 'Repeindre ou effacer des zones' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument() // keys go to the board again
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(board())
    })
    press('Escape') // no pending corner: stops selecting
    await expect.element(page.getByRole('region', { name: 'Zones à repeindre' })).not.toBeInTheDocument()
    click(cx, cy)
    expect(ws.sent).toEqual([{ x: 0, y: 0, c: 5 }]) // a click paints again
  })

  test('an admin goes to a report and dismisses it', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Modo', admin: true, banned: false, provider: 'google' }
    reports = [{ id: 'r1', x: 40, y: -3, reason: 'hate', comment: 'une croix', by: 'Minou', at: Date.now() }]
    await start()
    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('button', { name: 'Classer le signalement en 40, -3' }).click()
    await expect.element(page.getByText('Signalement classé')).toBeVisible()
    expect(reports).toEqual([])
    reports = [{ id: 'r2', x: 40, y: -3, reason: 'bug', comment: 'lent', by: '', at: Date.now() }]
    await page.getByRole('button', { name: 'Fermer' }).click()
    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('button', { name: 'Voir 40, -3' }).click()
    await vi.waitFor(() => {
      expect(fields()).toEqual([40, -3])
    })
  })

  test('an admin bans a pseudo', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Modo', admin: true, banned: false, provider: 'google' }
    await start()
    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('tab', { name: 'Personnes' }).click()
    await page.getByRole('textbox', { name: 'Pseudo' }).fill('Kevin')
    for (const [status, text] of [
      [204, 'Kevin : compte banni'],
      [404, 'Aucun compte avec ce pseudo'],
      [500, 'Impossible pour le moment'],
    ] as const) {
      adminStatus = status
      await page.getByRole('button', { name: 'Bannir' }).click()
      await expect.element(page.getByText(text)).toBeVisible()
    }
    expect(adminCalls.at(-1)).toEqual({ url: '/api/boards/main/ban', body: { pseudo: 'Kevin', banned: true } })
  })

  test('an admin lays the welcome image back on 0, 0; a refusal says why', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Modo', admin: true, banned: false, provider: 'google' }
    await start()
    await page.getByRole('button', { name: 'Modération' }).click()
    await page.getByRole('tab', { name: 'Toile' }).click()
    const canvas = new OffscreenCanvas(3, 1)
    const ctx = canvas.getContext('2d')
    ctx!.fillStyle = '#000000'
    ctx!.fillRect(0, 0, 2, 1)
    ctx!.fillStyle = '#E52521'
    ctx!.fillRect(2, 0, 1, 1)
    welcomePng = await canvas.convertToBlob()
    adminStatus = 500
    await page.getByRole('button', { name: "Poser l'accueil" }).click()
    await expect.element(page.getByText('Impossible pour le moment')).toBeVisible()
    adminStatus = 204
    adminCalls = []
    await page.getByRole('button', { name: "Poser l'accueil" }).click()
    await expect.element(page.getByText('Accueil posé')).toBeVisible()
    expect(adminCalls).toEqual([
      { url: '/api/boards/main/fill', body: { x0: -1, y0: 0, x1: 0, y1: 0, c: 5 } },
      { url: '/api/boards/main/fill', body: { x0: 1, y0: 0, x1: 1, y1: 0, c: 6 } },
    ])
  })

  test('anyone reports a drawing by clicking on it; a refusal says why', async () => {
    withAuth()
    await start()
    const flag = page.getByRole('button', { name: 'Signaler un dessin' })
    await flag.click()
    await announced('Cliquer sur le dessin à signaler')
    await expect.element(flag).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Fermer' }).click()
    await expect.element(page.getByText('Cliquer sur le dessin à signaler.')).not.toBeInTheDocument()
    await flag.click()
    await flag.click() // again: gives up
    await expect.element(flag).toHaveAttribute('aria-pressed', 'false')
    await flag.click()
    press('Escape')
    await expect.element(page.getByText('Cliquer sur le dessin à signaler.')).not.toBeInTheDocument()
    await flag.click()
    const bounds = board().getBoundingClientRect()
    click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
    await expect.element(page.getByText(/^Le dessin autour de/)).toBeVisible()
    await expect.element(page.getByText('Cliquer sur le dessin à signaler.')).not.toBeInTheDocument()
    for (const [status, text] of [
      [429, "Trop de signalements d'affilée, réessaie dans une minute"],
      [503, 'Impossible pour le moment'],
    ] as const) {
      reportStatus = status
      await page.getByRole('button', { name: 'Envoyer' }).click()
      await expect.element(page.getByRole('alert')).toHaveTextContent(text)
    }
    reportStatus = 204
    await page.getByRole('button', { name: 'Envoyer' }).click()
    await expect.element(page.getByText("Merci, c'est envoyé : la modération va regarder.")).toBeVisible()
    expect(reportCalls.at(-1)).toMatchObject({ reason: 'hate', comment: '' })
  })

  test('the keyboard picks the drawing to report too', async () => {
    withAuth()
    await start()
    await page.getByRole('button', { name: 'Signaler un dessin' }).click()
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(board())
    })
    press('Enter') // shows the cursor on 0, 0
    press('Enter')
    await expect.element(page.getByText('Le dessin autour de 0, 0 sera montré à la modération.')).toBeVisible()
  })

  test('anyone reports a bug from its own button', async () => {
    withAuth()
    await start()
    const bug = page.getByRole('button', { name: 'Signaler un bug' })
    await bug.click()
    await expect.element(bug).toHaveAttribute('aria-expanded', 'true') // its dialog is open
    await page.getByRole('textbox', { name: 'Description' }).fill('la palette reste fermée')
    await page.getByRole('button', { name: 'Envoyer' }).click()
    await expect.element(page.getByText("Merci, c'est envoyé : la modération va regarder.")).toBeVisible()
    expect(reportCalls.at(-1)).toEqual({ x: 0, y: 0, reason: 'bug', comment: 'la palette reste fermée' })
    await userEvent.keyboard('{Escape}')
    await expect.element(bug).not.toHaveAttribute('aria-expanded')
  })

  test('signs out', async () => {
    withAuth()
    me = { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'google' }
    await start()
    await page.getByRole('button', { name: /^Mon compte/ }).click()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await announced('Déconnecté')
  })
})

describe('template', () => {
  /** A 2 × 1 PNG: black, then red. */
  async function png() {
    const canvas = new OffscreenCanvas(2, 1)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = '#E52521'
    ctx.fillRect(1, 0, 1, 1)
    return new File([await canvas.convertToBlob()], 'logo.png', { type: 'image/png' })
  }
  /** A 12 × 12 sprite blown up to 10 px a pixel. */
  async function blownUp() {
    const canvas = new OffscreenCanvas(120, 120)
    const ctx = canvas.getContext('2d')!
    let seed = 3
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        seed = (seed * 16807) % 2147483647
        ctx.fillStyle = ['#000000', '#E52521', '#FFFFFF'][seed % 3]
        ctx.fillRect(x * 10, y * 10, 10, 10)
      }
    return new File([await canvas.convertToBlob()], 'sprite.png', { type: 'image/png' })
  }
  const saved = () =>
    JSON.parse(localStorage.getItem('pixels:template') ?? 'null') as { x: number; hidden: boolean } | null

  const drag = (from: [number, number], to: [number, number]) => {
    for (const [type, [x, y]] of [
      ['pointerdown', from],
      ['pointermove', to],
      ['pointerup', to],
    ] as const)
      board().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true }))
  }

  test('a new one: placed by hand or the arrows instead of painting, kept on the board, resized, deleted', async () => {
    const { ws } = await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), new File(['nope'], 'nope.png'))
    await expect.element(page.getByText('Image illisible')).toBeVisible()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), await png())
    await announced('Modèle ajouté : place-le sur la toile')
    board().focus()
    press('ArrowRight') // the arrows move it, not the cursor
    await announced('Modèle en 0, 0') // on pixels 0 and 1
    const bounds = board().getBoundingClientRect()
    const [cx, cy] = [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2] // the corner of pixel 0, 0
    drag([cx + 6, cy + 3], [cx + 106, cy + 3]) // from its middle (6 px a pixel), by hand
    await vi.waitFor(() => {
      expect((saved()?.x ?? 0) > 0).toBe(true)
    })
    expect(ws.sent).toEqual([]) // nothing painted
    const x = page.getByRole('spinbutton', { name: 'x' })
    await userEvent.fill(x, '9999')
    await userEvent.keyboard('{Enter}')
    await expect.element(x).toHaveValue(318) // stopped at the board's right edge (320), 2 pixels wide
    board().focus()
    press('ArrowRight')
    await announced('Modèle en 318, 0') // the arrows stop there too
    await page.getByRole('button', { name: 'Agrandir' }).click()
    await announced('Modèle de 4 × 2 pixels') // ×2 of the image
    await page.getByRole('button', { name: 'Fermer' }).click() // changes are made already: the cross only closes
    await announced('Modèle posé en 316, 0')
    expect(saved()).toMatchObject({ x: 316 })
    await page.getByRole('button', { name: 'Modèle' }).click()
    await vi.waitFor(() => {
      // The view comes onto it (on 316-319, 0): centred across, a little above it so the bar leaves it whole.
      const [, vx, vy] = /X\s*(-?\d+)\s*Y\s*(-?\d+)/.exec(document.querySelector('.coords')?.textContent ?? '') ?? []
      expect(Number(vx)).toBe(318)
      expect(Math.abs(Number(vy))).toBeLessThan(40)
    })
    await page.getByRole('button', { name: 'Supprimer' }).click()
    await announced('Modèle supprimé')
    expect(saved()).toBeNull()
    await expect.element(page.getByText('Quel modèle reproduire ?')).toBeVisible() // back to picking one
    await page.getByRole('button', { name: 'Modèle' }).click() // no template: the bar just closes
    await expect.element(page.getByLabelText('Choisir un modèle')).not.toBeInTheDocument()
  })

  test('blown-up pixel art comes back at its own pixels', async () => {
    await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), await blownUp())
    await announced('Pixel art de 12 × 12 pixels détecté : place-le sur la toile')
    await expect.element(page.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(12)
    await expect.element(page.getByText('× 12')).toBeVisible()
  })

  test('shared: sent with where to lay it, and laid there by whoever opens the file', async () => {
    await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    const file = await blownUp()
    await userEvent.upload(
      page.getByLabelText('Choisir un modèle'),
      new File([file], 'pixelnul-modele-x30-y-5-l6.png', { type: 'image/png' }),
    )
    await announced('Modèle partagé placé en 30, -5')
    await expect.element(page.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(6)

    // Not in headless Chromium: added for this test only.
    const share = vi.fn(() => Promise.resolve())
    const canShare = vi.fn(() => true)
    Object.defineProperties(navigator, {
      share: { value: share, configurable: true },
      canShare: { value: canShare, configurable: true },
    })
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, 'share')
      Reflect.deleteProperty(navigator, 'canShare')
    })
    await page.getByRole('button', { name: 'Partager' }).click()
    await vi.waitFor(() => {
      expect(JSON.stringify(share.mock.calls)).toContain('x 30, y -5, largeur 6')
    })
    canShare.mockReturnValue(false) // desktop Firefox
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await page.getByRole('button', { name: 'Partager' }).click()
    await announced('Image du modèle téléchargée, position copiée')
  })

  test('one laid before: edited again, closed by the cross, Enter or Escape, hidden by the eye or M, deleted', async () => {
    const { ws } = await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), await png())
    await announced('Modèle ajouté : place-le sur la toile') // read: a click now lays it
    const bounds = board().getBoundingClientRect()
    click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2 + 200) // off it: lays it, paints nothing
    await announced('Modèle posé en -1, 0')
    await expect.element(page.getByRole('region', { name: 'Modèle' })).not.toBeInTheDocument()
    expect(ws.sent).toEqual([])
    click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
    expect(ws.sent).toHaveLength(1) // laid: clicks paint again
    const edit = () => page.getByRole('button', { name: 'Modèle' }).click()
    await edit()
    await page.getByRole('button', { name: 'Agrandir' }).click()
    await expect.element(page.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(4)
    await userEvent.fill(page.getByRole('spinbutton', { name: 'x' }), '40') // a position shared by someone else
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => {
      expect(saved()).toMatchObject({ x: 40, y: 0 })
    })
    await page.getByRole('button', { name: 'Fermer' }).click()
    await announced('Modèle posé en 40, 0')
    await edit()
    await expect.element(page.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(4) // kept
    await expect.element(page.getByRole('button', { name: 'Masquer le modèle' })).toBeDisabled() // editing shows it
    board().focus()
    press('Enter') // closes too
    await announced('Modèle posé en 40, 0')
    await page.getByRole('button', { name: 'Masquer le modèle' }).click()
    await announced('Modèle masqué')
    expect(saved()).toMatchObject({ hidden: true })
    board().focus()
    press('m')
    await announced('Modèle affiché')
    expect(saved()).toMatchObject({ hidden: false })
    press('m')
    expect(saved()).toMatchObject({ hidden: true })
    await edit() // shown again
    expect(saved()).toMatchObject({ hidden: false })
    board().focus()
    press('Escape') // like the cross
    await announced('Modèle posé en 40, 0')
    expect(saved()).toMatchObject({ x: 40, placing: false })
    await edit()
    board().focus()
    press('m') // editing: M does nothing
    expect(saved()).toMatchObject({ hidden: false })
    await page.getByRole('button', { name: 'Supprimer' }).click()
    await announced('Modèle supprimé')
    expect(saved()).toBeNull()
    board().focus()
    press('Escape')
    await expect.element(page.getByText('Quel modèle reproduire ?')).not.toBeInTheDocument()
    press('m') // nothing to hide: opens the tool to pick one
    await expect.element(page.getByText('Quel modèle reproduire ?')).toBeVisible()
    expect(saved()).toBeNull()
  })

  test('following it paints its colour over it, the picked one elsewhere', async () => {
    const { ws } = await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), await png())
    await expect.element(page.getByRole('button', { name: 'Suivre le modèle' })).toBeDisabled() // placing it
    await page.getByRole('button', { name: 'Fermer' }).click()
    await page.getByRole('button', { name: 'Suivre le modèle' }).click()
    await announced('Un clic pose la couleur du modèle')
    await expect.element(page.getByRole('button', { name: 'Suivre le modèle' })).toHaveAttribute('aria-pressed', 'true')
    const bounds = board().getBoundingClientRect()
    const [cx, cy] = [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2]
    click(cx, cy) // 0, 0: the template's red pixel
    await announced('Rouge posé en 0, 0 (modèle)')
    click(cx, cy + 100) // off the template
    expect(ws.sent).toEqual([
      { x: 0, y: 0, c: 6 },
      { x: 0, y: expect.any(Number) as number, c: 5 },
    ])
    await page.getByRole('button', { name: 'Masquer le modèle' }).click()
    await expect.element(page.getByRole('button', { name: 'Suivre le modèle' })).toBeDisabled() // nothing to follow
    await page.getByRole('button', { name: 'Masquer le modèle' }).click()
    await page.getByRole('button', { name: 'Suivre le modèle' }).click()
    await announced('Un clic pose la couleur choisie')
  })

  test('remembered in this browser across visits', async () => {
    const first = await start()
    await page.getByRole('button', { name: 'Modèle' }).click()
    await userEvent.upload(page.getByLabelText('Choisir un modèle'), await png())
    await page.getByRole('button', { name: 'Modèle' }).click() // closing while placing lays it
    await announced('Modèle posé en -1, 0')
    expect(saved()?.x).toBe(-1)
    await first.screen.unmount()
    await start()
    // The real mouse stayed on the template button, which is gone: off the board, or its hover would take the
    // cursor's place (and the next tests' board would get it too).
    await userEvent.hover(page.getByRole('button', { name: 'Stats' }))
    board().focus()
    press('Enter') // the cursor on 0, 0: the template's red pixel
    await announced('0, 0 : Blanc, modèle : Rouge')
    await expect.element(page.getByText('Rouge', { exact: true })).toBeVisible() // in the pixel panel
  })
})

describe('targeted pixel history', () => {
  test('shown on hover, reloaded when the pixel changes', async () => {
    const { ws } = await start()
    info = { c: 5, changes: 2, lastChange: Date.now() - 5000, by: 'Minou' }
    const bounds = board().getBoundingClientRect()
    board().dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      }),
    )
    await expect.element(page.getByText("à l'instant par Minou")).toBeVisible()
    expect(fields()).toEqual([0, 0])

    info = { c: 2, changes: 3, lastChange: Date.now(), by: 'Pixel' }
    ws.receive({ t: 'b', p: [5, 5, 1, 0, 0, 2] })
    await expect.element(page.getByText("à l'instant par Pixel")).toBeVisible()

    board().dispatchEvent(new PointerEvent('pointerleave'))
    await expect.element(page.getByText(/ par /)).not.toBeInTheDocument()
  })

  test('names the colour of the pixel', async () => {
    await start()
    info = { c: 5, changes: 1, lastChange: Date.now() }
    const bounds = board().getBoundingClientRect()
    board().dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      }),
    )
    await expect.element(page.getByText('Noir', { exact: true })).toBeVisible()
  })

  test('hover too short, or server down: nothing is shown', async () => {
    await start()
    board().dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5 }))
    board().dispatchEvent(new PointerEvent('pointerleave')) // left before loading
    await new Promise((resolve) => setTimeout(resolve, 300))
    vi.mocked(fetch).mockImplementation(() => Promise.reject(new Error('panne')))
    board().dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50 }))
    await new Promise((resolve) => setTimeout(resolve, 300))
    await expect.element(page.getByText(/peint/)).not.toBeInTheDocument()
  })
})

describe('keyboard', () => {
  test('arrow cursor with announcements, Enter paints, Shift goes further', async () => {
    const { ws } = await start()
    board().focus()
    press('Enter') // first press: shows the cursor at the centre
    await announced('0, 0 : Blanc')
    info = { c: 5, changes: 1, lastChange: 1 }
    press('ArrowRight')
    await announced('1, 0 : Noir, 1 changement')
    info = { c: 5, changes: 4, lastChange: 1, by: 'Minou' }
    press('ArrowDown', { shiftKey: true })
    await announced('1, 10 : Noir, 4 changements, par Minou')
    expect(fields()).toEqual([1, 10])
    press(' ')
    expect(ws.sent).toEqual([{ x: 1, y: 10, c: 5 }])

    // The cursor moves before the info arrives: only the last position is announced.
    info = {}
    press('ArrowLeft')
    press('ArrowLeft')
    await announced('-1, 10 : Blanc')
  })

  test('the arrows take the focus from the button clicked last, so Enter paints', async () => {
    const { ws } = await start()
    await page.getByRole('button', { name: 'Grille' }).click()
    press('ArrowRight')
    expect(document.activeElement).toBe(board())
    press('Enter')
    expect(ws.sent).toHaveLength(1)
    await expect.element(page.getByRole('button', { name: 'Grille' })).toHaveAttribute('aria-pressed', 'false') // clicked once only
  })

  test('view, grid, palette and help shortcuts', async () => {
    await start()
    board().focus()
    press('+')
    press('-')
    press('0')
    press('g')
    await expect.poll(grid).toBe(false)
    press('n')
    await expect.poll(() => board().classList.contains('night')).toBe(true)
    press('c')
    await expect.element(page.getByRole('radio', { name: 'Noir' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}') // handled by the palette, not the board
    await expect.element(page.getByRole('radio', { name: 'Rouge' })).toHaveFocus()
    press('Escape')
    await expect.element(page.getByRole('radiogroup')).not.toBeInTheDocument()
    press('?')
    await expect.element(page.getByRole('heading', { name: 'Raccourcis clavier' })).toBeVisible()
    press('g') // help open: shortcuts are disabled
    await expect.poll(grid).toBe(false)
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument() // after its closing animation
    press('x') // key without a shortcut
  })

  test('the settings are applied and remembered', async () => {
    await start()
    await page.getByRole('button', { name: 'Grille' }).click()
    await expect.element(page.getByRole('button', { name: 'Grille' })).toHaveAttribute('aria-pressed', 'false')
    await page.getByRole('button', { name: 'Mode nuit' }).click()
    await expect.poll(() => board().classList.contains('night')).toBe(true)
    expect(JSON.parse(localStorage.getItem('pixels:settings') ?? '')).toEqual({
      grid: false,
      night: true,
      color: 5,
      follow: false,
    })
  })

  test('the statistics lead to the most disputed pixel', async () => {
    await start()
    await page.getByRole('button', { name: 'Stats' }).click()
    await expect.element(page.getByRole('heading', { name: 'Statistiques' })).toBeVisible()
    await page.getByRole('button', { name: 'Y aller' }).click()
    await vi.waitFor(() => {
      expect(fields()).toEqual([40, -3])
    })
  })

  test('the download button opens the download dialog', async () => {
    await start()
    await page.getByRole('button', { name: "Télécharger l'image" }).click()
    await expect.element(page.getByRole('heading', { name: "Télécharger l'image" })).toBeVisible()
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await page.getByRole('radio', { name: /^×2 / }).click()
    await page.getByRole('button', { name: /^Télécharger · / }).click()
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce()
    })
    save.mockRestore()
    await userEvent.keyboard('{Escape}')
  })

  test('the site panel opens the about dialog, which disables the shortcuts', async () => {
    await start()
    await page.getByRole('button', { name: 'À propos' }).click()
    await expect.element(page.getByRole('heading', { name: 'À propos' })).toBeVisible()
    press('g')
    await expect.poll(grid).toBe(true)
    await userEvent.keyboard('{Escape}')
  })

  test('the about dialog replays the welcome', async () => {
    await start()
    await page.getByRole('button', { name: 'À propos' }).click()
    await page.getByRole('button', { name: 'Revoir la présentation' }).click()
    await expect.element(page.getByRole('heading', { name: 'Bienvenue !' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
  })

  test('the navigation buttons zoom, recenter and open the help', async () => {
    await start()
    await page.getByRole('button', { name: 'Zoomer', exact: true }).click()
    await page.getByRole('button', { name: 'Dézoomer' }).click()
    await page.getByRole('button', { name: 'Recentrer sur 0, 0' }).click()
    await page.getByRole('button', { name: 'Raccourcis clavier' }).click()
    await expect.element(page.getByRole('heading', { name: 'Raccourcis clavier' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
  })
})

describe('loading', () => {
  test('server unreachable: loading at first, then a message instead of the board, inert shortcuts, then retry', async () => {
    let fail = true
    configResponse = () => (fail ? new Response('', { status: 503 }) : Response.json(config))
    const screen = await render(App)
    await expect.element(page.getByText('Chargement…')).toBeVisible() // a first failure is not shown
    await expect.element(page.getByRole('heading', { name: 'Petit souci technique' }), { timeout: 4000 }).toBeVisible()
    await expect.element(page.getByText('Chargement…')).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: 'Zoomer', exact: true })).not.toBeInTheDocument()
    for (const key of ['ArrowUp', 'Enter', '+', '-', '0', 'g', 'c', 'Escape']) press(key)
    fail = false
    await expect.element(page.getByRole('button', { name: 'Zoomer' }), { timeout: 3000 }).toBeVisible()
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument()
    await screen.unmount()
  })

  test('opens on 0, 0 and closes the connection when unmounted', async () => {
    const { screen } = await start()
    await frames()
    expect(fields()).toEqual([0, 0])
    await screen.unmount()
    expect(FakeWebSocket.last.readyState).toBe(3)
  })
})
