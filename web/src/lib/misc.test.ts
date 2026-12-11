// Small stateless modules: colours, dates, quota, API.
import { afterEach, expect, test, vi } from 'vitest'
import { deleteAccount, fetchConfig, fetchMe, fetchPixelInfo, savePseudo, signOut } from './api'
import { colorName } from './colors'
import { validPseudo } from './pseudo'
import { colorShares, paintedShare, percentLabel } from './stats'
import { quotaAt } from './quota'
import { loadSettings, saveSettings } from './settings'
import { ago, roughly } from './time'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('colorName: French name, or hex if unknown', () => {
  expect(colorName('#000000')).toBe('Noir')
  expect(colorName('#e52521')).toBe('Rouge')
  expect(colorName('#123456')).toBe('#123456')
})

test('ago: relative time in French', () => {
  const now = 1_000_000_000
  expect(ago(now - 5_000, now)).toBe('il y a 5\u00A0s') // no-break space before the unit
  expect(ago(now - 3 * 60_000, now)).toBe('il y a 3\u00A0min')
  expect(ago(now - 2 * 3_600_000, now)).toBe('il y a 2\u00A0h')
  expect(ago(now - 86_400_000, now)).toBe('hier')
})

test('roughly: rough age in French', () => {
  const now = 100_000_000_000
  const day = 86_400_000
  expect(roughly(now - 5_000, now)).toBe("à l'instant")
  expect(roughly(now - 12.5 * 60_000, now)).toBe('il y a 12 min')
  expect(roughly(now - 3.9 * 3_600_000, now)).toBe('il y a 3 h') // rounded down
  expect(roughly(now - 1.5 * day, now)).toBe('il y a 1 jour')
  expect(roughly(now - 6 * day, now)).toBe('il y a 6 jours')
  expect(roughly(now - 10 * day, now)).toBe("il y a plus d'une semaine")
  expect(roughly(now - 15 * day, now)).toBe('il y a plus de 2 semaines')
  expect(roughly(now - 25 * day, now)).toBe('il y a plus de 3 semaines')
  expect(roughly(now - 40 * day, now)).toBe("il y a plus d'un mois")
  expect(roughly(now - 400 * day, now)).toBe("il y a plus d'un an")
})

test('quotaAt: refill, cap and next pixel', () => {
  const rules = { burst: 10, refillMs: 2000 }
  const empty = quotaAt(rules, { n: 0, at: 0 }, 500)
  expect(empty).toEqual({ tokens: 0.25, available: 0, full: false, progress: 0.25, nextIn: 2 })
  const full = quotaAt(rules, { n: 9, at: 0 }, 60_000)
  expect(full).toEqual({ tokens: 10, available: 10, full: true, progress: 1, nextIn: 2 })
})

test('quotaAt: a clock a little older than the count loses nothing', () => {
  expect(quotaAt({ burst: 10, refillMs: 1000 }, { n: 10, at: 1000 }, 900).available).toBe(10)
})

test('the API returns the server JSON and fails on an HTTP error', async () => {
  const fetch = vi.fn(() => Promise.resolve(Response.json({ x: 1 })))
  vi.stubGlobal('fetch', fetch)
  await expect(fetchConfig()).resolves.toEqual({ x: 1 })
  expect(fetch).toHaveBeenCalledWith('/api/config', undefined)
  await expect(fetchPixelInfo(-3, 4)).resolves.toEqual({ x: 1 })
  expect(fetch).toHaveBeenLastCalledWith('/api/boards/main/pixels/-3/4', undefined)

  fetch.mockImplementation(() => Promise.resolve(new Response('', { status: 500 })))
  await expect(fetchConfig()).rejects.toThrow('/api/config : 500')
})

test('account calls: refusals are explained, other failures throw', async () => {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/api/me' && !init) return Promise.resolve(Response.json(null))
    return Promise.resolve(new Response(null, { status: 204 }))
  })
  vi.stubGlobal('fetch', fetch)
  await expect(fetchMe()).resolves.toBeNull()
  await expect(savePseudo('Minou')).resolves.toBeNull()
  expect(fetch).toHaveBeenLastCalledWith('/api/me/pseudo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"pseudo":"Minou"}',
  })
  await signOut()
  expect(fetch).toHaveBeenLastCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
  await deleteAccount()
  expect(fetch).toHaveBeenLastCalledWith('/api/me', expect.objectContaining({ method: 'DELETE' }))

  for (const [status, reason] of [
    [409, 'Ce pseudo est déjà pris'],
    [400, 'trop court'],
    [403, 'Ce compte est banni'],
    [429, 'Un seul changement de pseudo par semaine'],
  ] as const) {
    fetch.mockImplementationOnce(() => Promise.resolve(new Response(`${reason}\n`, { status })))
    await expect(savePseudo('x')).resolves.toBe(reason)
  }
  fetch.mockImplementation(() => Promise.resolve(new Response('', { status: 500 })))
  await expect(savePseudo('x')).resolves.toBe("Impossible d'enregistrer pour le moment")
  await expect(signOut()).rejects.toThrow('/api/auth/logout : 500')
})

test('a save while offline resolves to its refusal instead of hanging', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
  )
  await expect(savePseudo('x')).resolves.toBe("Impossible d'enregistrer pour le moment")
})

test('settings: defaults, remembered, safe when storage fails', () => {
  localStorage.clear()
  expect(loadSettings()).toEqual({ grid: true, night: false, color: 5, follow: false })
  saveSettings({ grid: false, night: true, color: 12, follow: true })
  expect(loadSettings()).toEqual({ grid: false, night: true, color: 12, follow: true })
  localStorage.setItem('pixels:settings', '{oops')
  expect(loadSettings().grid).toBe(true)
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(() => {
    saveSettings({ grid: true, night: false, color: 5, follow: false })
  }).not.toThrow()
  set.mockRestore()
  localStorage.clear()
})

test('stats: painted share, colour shares, hour labels, percentages', () => {
  expect(paintedShare({ painted: 0, pixels: 100 })).toBe('0 %')
  expect(paintedShare({ painted: 1, pixels: 100_000 })).toBe('< 0,1 %')
  expect(paintedShare({ painted: 125, pixels: 1000 })).toBe('12,5 %')
  expect(colorShares([50, 1, 0, 3])).toEqual([
    { c: 3, count: 3, share: 0.75 },
    { c: 1, count: 1, share: 0.25 },
  ])
  expect(percentLabel(0.004)).toBe('1 %')
  expect(percentLabel(0.366)).toBe('37 %')
})

test('validPseudo: the server rule', () => {
  expect(['Léo', 'Minou42', '42Minou', 'Œuf'].map(validPseudo)).toEqual([true, true, true, true])
  expect(['ab', 'a b c', 'a.b-c', 'x'.repeat(21), 'L\u0435o'].map(validPseudo)).toEqual([
    false,
    false,
    false,
    false,
    false,
  ])
})
