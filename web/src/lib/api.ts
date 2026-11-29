// HTTP calls to the server (chunks are loaded by engine/chunks.ts).

/** Board configuration. palette = colour rows; a colour's index = its position once the rows are flattened. */
export type Config = {
  chunkSize: number
  worldWidth: number // the world is centred on 0, 0
  worldHeight: number
  palette: string[][]
  quota: { burst: number; refillMs: number } // refillMs = 0: unlimited
  auth: string[] // sign-in providers ('google', 'discord'); any: painting needs an account with a pseudo
}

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

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} : ${String(r.status)}`)
  return r.json() as Promise<T>
}

/** World statistics, recomputed by the server at most every 10 s. colors[c] = pixels of colour c on the
 *  board (0 = white, never painted included); hours = paints per hour over the last 24 h, oldest first. */
export type Stats = {
  placed: number
  painted: number
  pixels: number
  online: number // connected visitors: an account or an IP, whatever its number of tabs
  visitors: number // visitors today (UTC day), estimated
  hottest: { x: number; y: number; changes: number } | null
  colors: number[]
  hours: number[]
  top: { pseudo: string; n: number }[] // most paints today (UTC day), best first
}

/** A chunk's bytes: one per pixel, its colour index. */
export async function fetchChunk(cx: number, cy: number): Promise<Uint8Array> {
  const url = `/api/chunks/${String(cx)}/${String(cy)}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} : ${String(r.status)}`)
  return new Uint8Array(await r.arrayBuffer())
}

export const fetchConfig = () => getJSON<Config>('/api/config')

export const fetchStats = () => getJSON<Stats>('/api/stats')

export const fetchPixelInfo = (x: number, y: number) => getJSON<PixelInfo>(`/api/pixels/${String(x)}/${String(y)}`)

/** Signed-in user, or null. */
export const fetchMe = () => getJSON<User | null>('/api/me')

// JSON body: not a "simple" request, so another site cannot send it with our cookie.
const postJSON = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** The refusal for a failure that is not the user's: the server is down, or answered something unexpected. */
export const LATER = 'Impossible pour le moment'

/** Chooses or changes the pseudo. Resolves to the reason of a refusal, or null once saved. */
export async function savePseudo(pseudo: string): Promise<string | null> {
  const r = await postJSON('/api/me/pseudo', { pseudo })
  if (r.ok) return null
  if ([400, 403, 409, 429].includes(r.status)) return (await r.text()).trim() // invalid, banned, taken, too soon
  return "Impossible d'enregistrer pour le moment"
}

/** Admin: fills a rectangle, corners included, in colour c. Resolves to the reason of a refusal, or null once done. */
export async function fillRect(x0: number, y0: number, x1: number, y1: number, c: number): Promise<string | null> {
  const r = await postJSON('/api/admin/fill', { x0, y0, x1, y1, c })
  if (r.ok) return null
  if (r.status === 400) return 'Un coin est hors de la toile'
  if (r.status === 413) return 'Trop grand : 65 536 pixels au plus'
  return LATER
}

/** Admin: empties the board (the server keeps a backup). Resolves to the reason of a refusal, or null once done. */
export async function resetBoard(): Promise<string | null> {
  const r = await postJSON('/api/admin/reset', { confirm: 'EFFACER' })
  return r.ok ? null : LATER
}

/** Admin: bans the owner of a pseudo, or lifts the ban. Resolves to the reason of a refusal, or null once done. */
export async function setBanned(pseudo: string, banned: boolean): Promise<string | null> {
  const r = await postJSON('/api/admin/ban', { pseudo, banned })
  if (r.ok) return null
  if (r.status === 404) return (await r.text()).trim()
  return LATER
}

/** A player's report of the content around x, y, or of a bug. by: pseudo of the reporter, '' if signed out. */
export type Report = { id: string; x: number; y: number; reason: string; comment: string; by: string; at: number }

/** Reports the content around x, y (or a bug: reason 'bug'). Resolves to the reason of a refusal, or null once sent. */
export async function sendReport(x: number, y: number, reason: string, comment: string): Promise<string | null> {
  const r = await postJSON('/api/reports', { x, y, reason, comment })
  if (r.ok) return null
  if (r.status === 429) return "Trop de signalements d'affilée, réessaie dans une minute"
  return LATER
}

/** Admin: the pending reports, newest first. */
export const fetchReports = () => getJSON<Report[]>('/api/admin/reports')

/** Admin: removes a handled report. */
export const dismissReport = (id: string) => send('DELETE', `/api/admin/reports/${encodeURIComponent(id)}`)

async function send(method: string, url: string) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' } })
  if (!r.ok) throw new Error(`${url} : ${String(r.status)}`)
}

export const signOut = () => send('POST', '/api/auth/logout')

/** Deletes the account; its past pixels stay, anonymous. */
export const deleteAccount = () => send('DELETE', '/api/me')
