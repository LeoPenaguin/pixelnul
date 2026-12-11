// HTTP calls to the server (chunks are loaded by engine/chunks.ts).
import type { Rect } from './engine/camera'

/** Board configuration. palette = colour rows; a colour's index = its position once the rows are flattened. */
export type Config = {
  chunkSize: number
  worldWidth: number // the board's, from its Board; the world is centred on 0, 0
  worldHeight: number
  palette: string[][]
  quota: { burst: number; refillMs: number } // refillMs = 0: unlimited
  auth: string[] // sign-in providers ('google', 'discord', 'github'); any: painting needs an account with a pseudo
}

/** What the asking user may do on a board. */
export type Access = { see: boolean; place: boolean; admin: boolean; own: boolean }

/** A board: its settings, its size, and the asking user's rights there.
 *  see: everyone, signedin or invited; place: signedin, invited or team. */
export type Board = {
  id: string
  title: string
  description: string
  size: string
  see: string
  place: string
  created: number
  width: number
  height: number
  access: Access
}

/** URL of a route of the page's board: the public one, the only one so far. */
const boardUrl = (path: string) => `/api/boards/main${path}`

/** Signed-in user; pseudo is empty until chosen. admin: may moderate; banned: may no longer paint. */
export type User = { id: string; pseudo: string; admin: boolean; banned: boolean; provider: string }

/** A pixel's history; lastChange (Unix ms) is null if its colour never changed; by = pseudo of the
 *  last painter, null if anonymous or deleted. */
export type PixelInfo = {
  x: number
  y: number
  c: number
  changes: number
  lastChange: number | null
  by: string | null
}

/** An HTTP error answer. */
export class HttpError extends Error {
  constructor(
    url: string,
    readonly status: number,
  ) {
    super(`${url} : ${String(status)}`)
  }
}

/** fetch that rejects on an HTTP error, not only on a network one. */
async function fetchOk(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  if (!response.ok) throw new HttpError(url, response.status)
  return response
}

const getJSON = async <T>(url: string) => (await fetchOk(url)).json() as Promise<T>

/** World statistics, recomputed by the server at most every 10 s. colors[c] = pixels of colour c on the
 *  board (0 = white, never painted included). */
export type Stats = {
  placed: number
  painted: number
  pixels: number
  hottest: { x: number; y: number; changes: number; c: number } | null // c: its colour now
  colors: number[]
}

/** A chunk's bytes: one per pixel, its colour index. */
export async function fetchChunk(cx: number, cy: number): Promise<Uint8Array> {
  const response = await fetchOk(boardUrl(`/chunks/${String(cx)}/${String(cy)}`))
  return new Uint8Array(await response.arrayBuffer())
}

/** What is the same on every board: the Config but the size. */
export const fetchConfig = () => getJSON<Omit<Config, 'worldWidth' | 'worldHeight'>>('/api/config')

/** The page's board, with what the user may do there; rejects with an HttpError 401 or 403 when it cannot be seen. */
export const fetchBoard = () => getJSON<Board>(boardUrl(''))

export const fetchStats = () => getJSON<Stats>(boardUrl('/stats'))

export const fetchPixelInfo = (x: number, y: number) =>
  getJSON<PixelInfo>(boardUrl(`/pixels/${String(x)}/${String(y)}`))

/** Signed-in user, or null. */
export const fetchMe = () => getJSON<User | null>('/api/me')

// JSON body: not a "simple" request, so another site cannot send it with our cookie. Offline, an error answer (status
// 0): every caller then gives its « later » refusal instead of hanging.
const postJSON = (url: string, body: unknown, method = 'POST') =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() =>
    Response.error(),
  )

/** The refusal for a failure that is not the user's: the server is down, or answered something unexpected. */
export const LATER = 'Impossible pour le moment'

/** Chooses or changes the pseudo. Resolves to the reason of a refusal, or null once saved. */
export async function savePseudo(pseudo: string): Promise<string | null> {
  const response = await postJSON('/api/me/pseudo', { pseudo })
  if (response.ok) return null
  if ([400, 403, 409, 429].includes(response.status)) return (await response.text()).trim() // invalid, banned, taken, too soon
  return "Impossible d'enregistrer pour le moment"
}

/** Admin: fills a rectangle, corners included, in colour c. Resolves to the reason of a refusal, or null once done. */
export async function fillRect(rect: Rect, c: number): Promise<string | null> {
  const response = await postJSON(boardUrl('/fill'), { ...rect, c })
  if (response.ok) return null
  if (response.status === 400) return 'Un coin est hors de la toile'
  if (response.status === 413) return 'Trop grand : 65 536 pixels au plus'
  return LATER
}

/** Admin: bans the owner of a pseudo, or lifts the ban. Resolves to the reason of a refusal, or null once done. */
export async function setBanned(pseudo: string, banned: boolean): Promise<string | null> {
  const response = await postJSON(boardUrl('/ban'), { pseudo, banned })
  if (response.ok) return null
  if (response.status === 404) return (await response.text()).trim()
  return LATER
}

/** A player's report of the content around x, y, or of a bug. by: pseudo of the reporter, '' if signed out. */
export type Report = { id: string; x: number; y: number; reason: string; comment: string; by: string; at: number }

/** Reports the content around x, y (or a bug: reason 'bug'). Resolves to the reason of a refusal, or null once sent. */
export async function sendReport(x: number, y: number, reason: string, comment: string): Promise<string | null> {
  const response = await postJSON(boardUrl('/reports'), { x, y, reason, comment })
  if (response.ok) return null
  if (response.status === 429) return "Trop de signalements d'affilée, réessaie dans une minute"
  return LATER
}

/** Admin: the pending reports, newest first. */
export const fetchReports = () => getJSON<Report[]>(boardUrl('/reports'))

/** Admin: removes a handled report. */
export const dismissReport = (id: string) => send('DELETE', boardUrl(`/reports/${encodeURIComponent(id)}`))

async function send(method: string, url: string) {
  await fetchOk(url, { method, headers: { 'Content-Type': 'application/json' } })
}

export const signOut = () => send('POST', '/api/auth/logout')

/** Deletes the account; its past pixels stay, anonymous. */
export const deleteAccount = () => send('DELETE', '/api/me')

/** A role on a board: admin (administrateur), player (joueur) or viewer (spectateur). */
export type Role = 'admin' | 'player' | 'viewer'

/** Someone with a role on the board. */
export type Person = { pseudo: string; role: Role }

/** Owner: the board's people with a role, by pseudo. */
export const fetchPeople = () => getJSON<Person[]>(boardUrl('/people'))

/** Owner: gives the owner of a pseudo a role on the board, or takes it back (''). Resolves to the reason of a refusal, or null once done. */
export async function setRole(pseudo: string, role: Role | ''): Promise<string | null> {
  const response = await postJSON(boardUrl('/people'), { pseudo, role })
  if (response.ok) return null
  if (response.status === 404) return (await response.text()).trim()
  return LATER
}

/** Owner: who may see the board (everyone, signedin, invited) and place pixels on it (signedin, invited, team). Resolves to the reason of a refusal, or null once saved. */
export async function saveBoardAccess(see: string, place: string): Promise<string | null> {
  const response = await postJSON(boardUrl(''), { see, place }, 'PATCH')
  return response.ok ? null : LATER
}
