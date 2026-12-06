// Figures of the Stats dialog, computed from the server's answer.
import type { Stats } from './api'

/** Share of the board painted, to 0.1 %; a few pixels do not read as "0 %". */
export function paintedShare(stats: Pick<Stats, 'painted' | 'pixels'>) {
  const percent = Math.round((stats.painted / stats.pixels) * 1000) / 10
  return stats.painted && !percent ? '< 0,1 %' : `${percent.toLocaleString('fr-FR')} %`
}

/** Painted colours (white is mostly the empty background), largest first, each with its share of them. */
export function colorShares(counts: number[]) {
  const shown = counts.map((count, c) => ({ c, count })).filter((entry) => entry.c !== 0 && entry.count > 0)
  const total = shown.reduce((sum, entry) => sum + entry.count, 0)
  return shown
    .toSorted((first, second) => second.count - first.count)
    .map((entry) => ({ ...entry, share: entry.count / total }))
}

/** « 37 % », never « 0 % » for a colour that is there. */
export const percentLabel = (share: number) => `${String(Math.max(1, Math.round(share * 100)))} %`
