import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import './app.css'
import App from './App.svelte'
import type { Board, User } from './lib/api'
import { Session } from './session.svelte'
import { FakeWebSocket, board as mainBoard, config, stubFetch, stubWebSocket } from './test/fakes'

const BOARD = '/api/boards/main'
let board: Board
let me: User | null
let boardDown: boolean // GET on the board fails
let failedReads: number // GETs on the board that failed
let boardStatus: number // answer of GET on the board when it does not fail
let calls: { method: string; url: string; body: unknown }[]
let answer: number // answer of the owner's changes

beforeEach(() => {
  localStorage.setItem('pixels:settings', JSON.stringify({ color: 1 })) // a colour of the fake palette
  board = { ...mainBoard }
  me = { id: 'u1', pseudo: 'Leo', admin: false, banned: false, provider: 'google' }
  boardDown = false
  failedReads = 0
  boardStatus = 200
  calls = []
  answer = 204
  stubWebSocket()
  stubFetch({
    '/api/config': () => Response.json({ ...config, auth: ['google'] }),
    '/api/me': () => Response.json(me),
    '/api/auth/logout': () => new Response(null, { status: 204 }),
    [`${BOARD}/people`]: (url, init) => {
      if (!init?.method) return Response.json([{ pseudo: 'Kevin', role: 'admin' }])
      return record(url, init)
    },
    [`${BOARD}/`]: () => new Response(new Uint8Array()), // chunks; the pixels' history fails, harmlessly
    [BOARD]: (url, init) => {
      if (init?.method) return record(url, init)
      if (boardDown) {
        failedReads++
        return new Response('', { status: 500 })
      }
      return boardStatus === 200 ? Response.json(board) : new Response('', { status: boardStatus })
    },
  })
})

function record(url: string, init: RequestInit) {
  calls.push({ method: init.method ?? 'GET', url, body: JSON.parse(init.body as string) })
  return answer === 404
    ? new Response('Aucun compte avec ce pseudo\n', { status: 404 })
    : new Response(null, { status: answer })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

const announced = (text: string) =>
  vi.waitFor(() => {
    expect(document.querySelector('[aria-live]')?.textContent).toBe(text)
  })

async function start() {
  const screen = await render(App)
  await expect.element(page.getByRole('button', { name: 'Zoomer' })).toBeVisible()
  FakeWebSocket.last.open()
  return screen
}

/** Clicks the middle of the board. */
function clickBoard() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.world')!
  canvas.setPointerCapture = vi.fn()
  const bounds = canvas.getBoundingClientRect()
  for (const type of ['pointerdown', 'pointerup'])
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
        pointerId: 1,
        button: 0,
        bubbles: true,
      }),
    )
}

test('without the right to place: no pixel goes, and it says why', async () => {
  board.access = { see: true, place: false, admin: false, own: false }
  await start()
  clickBoard()
  await announced('Tu ne peux pas poser de pixels sur cette toile')
  expect(FakeWebSocket.last.sent).toEqual([])
})

test('the board makes its team admins', async () => {
  board.access = { see: true, place: true, admin: true, own: true }
  await start()
  await expect.element(page.getByRole('button', { name: 'Modération' })).toBeVisible()
})

test('signing out keeps the board when it can no longer be read', async () => {
  await start()
  boardDown = true
  await page.getByRole('button', { name: 'Mon compte : Leo' }).click()
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await announced('Déconnecté')
  await expect.element(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
})

test('a board it may not see: why, and how to sign in', async () => {
  for (const [status, title, text] of [
    [401, 'Toile privée', 'Connecte-toi pour la voir.'],
    [403, 'Accès refusé', "Cette toile est réservée à ses invités : demande à son équipe de t'inviter."],
  ] as const) {
    boardStatus = status
    const screen = await render(App)
    await expect.element(page.getByRole('heading', { name: title })).toBeVisible()
    await expect.element(page.getByText(text)).toBeVisible()
    expect(page.getByRole('link', { name: 'Continuer avec Google' }).elements()).toHaveLength(status === 401 ? 1 : 0)
    expect(document.querySelector<HTMLElement>('.top-left')?.hidden).toBe(true)
    await screen.unmount()
  }
})

test('signed out of a board only its people see: refused, and no longer connected', async () => {
  await start()
  const sockets = FakeWebSocket.instances.length
  boardStatus = 401
  await page.getByRole('button', { name: 'Mon compte : Leo' }).click()
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect.element(page.getByRole('heading', { name: 'Toile privée' })).toBeVisible()
  expect(FakeWebSocket.last.readyState).toBe(3) // closed
  expect(FakeWebSocket.instances).toHaveLength(sockets) // and no new one
  expect(document.querySelector<HTMLElement>('canvas.world')?.hidden).toBe(true)
})

test('a connection closed on a board turned private: refused, and no longer connected', async () => {
  await start()
  const sockets = FakeWebSocket.instances.length
  boardStatus = 403 // the owner made it private: the server closed the connections
  FakeWebSocket.last.close()
  await expect.element(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible()
  await new Promise((resolve) => setTimeout(resolve, 2100)) // past the reconnection delay
  expect(FakeWebSocket.instances).toHaveLength(sockets) // no new attempt
})

test('a connection closed after the rights changed: the new ones apply', async () => {
  await start()
  board.access = { ...board.access, place: false }
  FakeWebSocket.last.close()
  await page.getByRole('application').click()
  await expect.element(page.getByText('Tu ne peux pas poser de pixels sur cette toile')).toBeInTheDocument()
})

test('its owner saves who sees it and gives roles', async () => {
  board.access = { see: true, place: true, admin: true, own: true }
  await start()
  await page.getByRole('button', { name: 'Modération' }).click()
  await page.getByRole('tab', { name: 'Toile' }).click()
  await page.getByRole('radio', { name: 'Connectés avec un compte' }).first().click()
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect.element(page.getByText('Accès enregistré')).toBeVisible()
  answer = 500
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect.element(page.getByRole('tabpanel').getByText('Impossible pour le moment')).toBeVisible()
  await page.getByRole('tab', { name: 'Personnes' }).click()
  await expect.element(page.getByText('Kevin · Administrateur')).toBeVisible()
  await page.getByRole('textbox', { name: 'Pseudo à qui donner un rôle' }).fill('Minou')
  await page.getByRole('button', { name: 'Donner le rôle' }).click()
  await expect.element(page.getByRole('tabpanel').getByText('Impossible pour le moment')).toBeVisible()
  answer = 404
  await page.getByRole('button', { name: 'Donner le rôle' }).click()
  await expect.element(page.getByText('Aucun compte avec ce pseudo')).toBeVisible()
  answer = 204
  await page.getByRole('button', { name: 'Donner le rôle' }).click()
  await expect.element(page.getByText('Minou : administrateur')).toBeVisible()
  expect(calls.map((call) => [call.method, call.url, call.body])).toEqual([
    ['PATCH', BOARD, { see: 'signedin', place: 'signedin' }],
    ['PATCH', BOARD, { see: 'signedin', place: 'signedin' }],
    ['POST', `${BOARD}/people`, { pseudo: 'Minou', role: 'admin' }],
    ['POST', `${BOARD}/people`, { pseudo: 'Minou', role: 'admin' }],
    ['POST', `${BOARD}/people`, { pseudo: 'Minou', role: 'admin' }],
  ])
  expect(board.see).toBe('everyone') // the fake's copy: the session's own board changed, not this one
})

test('a board that fails to load for another reason: retried', async () => {
  boardDown = true
  await render(App)
  await vi.waitFor(() => {
    expect(failedReads).toBe(1)
  })
  await expect.element(page.getByRole('status')).toHaveTextContent('Chargement…')
  boardDown = false
  await expect.element(page.getByRole('button', { name: 'Zoomer' }), { timeout: 4000 }).toBeVisible()
})

test('the session before its board loads', () => {
  const session = new Session()
  session.named('Minou') // nobody to name yet
  expect(session.user).toBeNull()
  expect(session.blocked).toBe('')
})
