// Display preferences, remembered in this browser.

export type Settings = {
  grid: boolean
  night: boolean // board dimmed, easier on tired eyes
}

const KEY = 'pixels:settings'
const DEFAULTS: Settings = { grid: true, night: false }

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }
  } catch {
    return { ...DEFAULTS } // storage blocked or corrupted: defaults
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage blocked (private browsing): the settings last for this visit only
  }
}
