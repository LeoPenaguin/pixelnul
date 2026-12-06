// Display preferences, remembered in this browser.

export type Settings = {
  grid: boolean
  night: boolean // board dimmed, easier on tired eyes
  color: number // last colour picked, index in the flattened palette
  follow: boolean // a click over the template paints the template's colour there
}

const KEY = 'pixels:settings'
const DEFAULTS: Settings = { grid: true, night: false, color: 5, follow: false } // black

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }
  } catch {
    return { ...DEFAULTS } // storage blocked or corrupted: defaults
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // storage blocked (private browsing): the settings last for this visit only
  }
}
