// Figures of the Stats dialog, computed from the server's answer.
import type { Stats } from './api'

/** Share of the board painted, to 0.1 %; a few pixels do not read as "0 %". */
export function paintedShare(s: Pick<Stats, 'painted' | 'pixels'>) {
  const pct = Math.round((s.painted / s.pixels) * 1000) / 10
  return s.painted && !pct ? '< 0,1 %' : `${pct.toLocaleString('fr-FR')} %`
}

/** Painted colours (white is mostly the empty background), largest first, each with its share of them. */
export function colorShares(counts: number[]) {
  const shown = counts.map((count, c) => ({ c, count })).filter((e) => e.c !== 0 && e.count > 0)
  const total = shown.reduce((a, e) => a + e.count, 0)
  return shown.sort((a, b) => b.count - a.count).map((e) => ({ ...e, share: e.count / total }))
}

/** « 14 h »: the hour of the i-th of the 24 bars, the last one being the current hour `now`. */
export const hourLabel = (i: number, now: number) => `${String((now - 23 + i + 24) % 24)} h`

/** « 37 % », never « 0 % » for a colour that is there. */
export const pct = (share: number) => `${String(Math.max(1, Math.round(share * 100)))} %`
