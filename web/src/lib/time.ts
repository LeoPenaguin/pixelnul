import { plural } from './format'

const relativeTime = new Intl.RelativeTimeFormat('fr', { numeric: 'auto', style: 'short' }) // short: fits the narrow panels

const UNITS = [
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
] as const

/** Relative time in French (UI language): « il y a 3 min », « hier »… */
export function ago(ms: number, now: number): string {
  const seconds = Math.round((ms - now) / 1000)
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relativeTime.format(Math.round(seconds / size), unit)
  }
  return relativeTime.format(seconds, 'second')
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

// Upper bound (excluded) of each fixed label; from a minute to a week, roughly() gives the exact age instead.
const ROUGH_STEPS = [
  [MINUTE_MS, "à l'instant"],
  [14 * DAY_MS, "il y a plus d'une semaine"],
  [21 * DAY_MS, 'il y a plus de 2 semaines'],
  [30 * DAY_MS, 'il y a plus de 3 semaines'],
  [365 * DAY_MS, "il y a plus d'un mois"],
] as const

/** Age in French: exact under a week (« il y a 12 min », « il y a 3 h », « il y a 2 jours »), rough after (« il y a plus d'un mois »). */
export function roughly(ms: number, now: number): string {
  const age = now - ms
  if (age >= MINUTE_MS && age < HOUR_MS) return `il y a ${String(Math.floor(age / MINUTE_MS))} min`
  if (age >= HOUR_MS && age < DAY_MS) return `il y a ${String(Math.floor(age / HOUR_MS))} h`
  if (age >= DAY_MS && age < 7 * DAY_MS) return `il y a ${plural(Math.floor(age / DAY_MS), 'jour')}`
  return ROUGH_STEPS.find(([limit]) => age < limit)?.[1] ?? "il y a plus d'un an"
}
