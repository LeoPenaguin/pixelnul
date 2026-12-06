// French number and plural formatting for the UI.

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
