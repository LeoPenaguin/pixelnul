// French number and plural formatting for the UI.
import { colorName } from './colors'

/** 12 345 (French thousands separator). */
export const formatNumber = (value: number) => value.toLocaleString('fr-FR')

/** « 1 pixel posé », « 3 pixels posés »: every word takes an s above 1 (French rule: 0 and 1 are singular). */
export const plural = (count: number, words: string) =>
  `${formatNumber(count)} ${
    count > 1
      ? words
          .split(' ')
          .map((word) => `${word}s`)
          .join(' ')
      : words
  }`

/** What a screen reader says of a pixel: « 1, 10 : Noir, 4 changements, par Minou, modèle : Rouge ». `wanted`: the
 *  template's colour there, if any. */
export function describePixel(
  pixel: { x: number; y: number; changes: number; by: string | null },
  color: string,
  wanted: string | null | undefined,
) {
  const changes = pixel.changes ? `, ${plural(pixel.changes, 'changement')}` : ''
  const by = pixel.by ? `, par ${pixel.by}` : ''
  const model = wanted ? `, modèle : ${colorName(wanted)}` : ''
  return `${String(pixel.x)}, ${String(pixel.y)} : ${colorName(color)}${changes}${by}${model}`
}
