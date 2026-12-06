// Keyboard shortcuts: maps a key to an action without running it (testable on its own).

type Simple =
  'place' | 'zoomIn' | 'zoomOut' | 'recenter' | 'grid' | 'night' | 'palette' | 'template' | 'help' | 'escape'
export type Action = { type: 'move'; dx: number; dy: number } | { type: Simple }

const ARROWS: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const KEYS: Partial<Record<string, Simple>> = {
  '+': 'zoomIn',
  '=': 'zoomIn',
  '-': 'zoomOut',
  '0': 'recenter',
  g: 'grid',
  n: 'night',
  c: 'palette',
  m: 'template',
  '?': 'help',
  Escape: 'escape',
}

type Key = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>

/** A key's action, or null. `onBoard`: focus is on the board (or nowhere), where Enter and Space
 *  paint a pixel; elsewhere they keep their role (activating a button). */
export function shortcut(pressed: Key, onBoard: boolean): Action | null {
  if (pressed.ctrlKey || pressed.metaKey || pressed.altKey) return null // browser shortcuts (Ctrl + -, Cmd + 0…)
  const arrow = ARROWS[pressed.key]
  if (arrow) {
    const step = pressed.shiftKey ? 10 : 1
    return { type: 'move', dx: arrow[0] * step, dy: arrow[1] * step }
  }
  if (pressed.key === 'Enter' || pressed.key === ' ') return onBoard ? { type: 'place' } : null
  const type = KEYS[pressed.key.length === 1 ? pressed.key.toLowerCase() : pressed.key]
  return type ? { type } : null
}

/** Palette navigation (rows of different lengths): the new index, or null if the key is not for
 *  the palette. Left / right walk through every colour, up / down change rows keeping the column. */
export function paletteMove(key: string, index: number, rows: string[][]): number | null {
  const total = rows.reduce((sum, row) => sum + row.length, 0)
  const starts = rows.map((_, rowIndex) => rows.slice(0, rowIndex).reduce((sum, row) => sum + row.length, 0))
  const row = starts.findLastIndex((start) => start <= index)
  switch (key) {
    case 'ArrowLeft':
      return (index - 1 + total) % total
    case 'ArrowRight':
      return (index + 1) % total
    case 'ArrowUp':
    case 'ArrowDown': {
      const next = (row + (key === 'ArrowUp' ? rows.length - 1 : 1)) % rows.length
      return starts[next] + Math.min(index - starts[row], rows[next].length - 1)
    }
    case 'Home':
      return 0
    case 'End':
      return total - 1
    default:
      return null
  }
}

/** The shortcuts handled above, grouped as the help dialog lists them. `joiner` goes between the keys. */
export const SHORTCUTS: {
  title: string
  items: { keys: string[] /* text, or an icon: left, up, right, down, plus, minus */; joiner: string; label: string }[]
}[] = [
  {
    title: 'Se déplacer',
    items: [
      { keys: ['left', 'up', 'right', 'down'], joiner: ' ', label: 'Déplacer le curseur' },
      { keys: ['Maj', 'flèches'], joiner: ' + ', label: 'Aller 10 pixels plus loin' },
      { keys: ['plus', 'minus'], joiner: ' ', label: 'Zoomer / dézoomer' },
      { keys: ['0'], joiner: '', label: 'Revenir en 0, 0' },
    ],
  },
  {
    title: 'Poser',
    items: [
      { keys: ['Entrée', 'Espace'], joiner: ' ou ', label: 'Poser un pixel' },
      { keys: ['C'], joiner: '', label: 'Ouvrir les couleurs' },
    ],
  },
  {
    title: 'Affichage',
    items: [
      { keys: ['G'], joiner: '', label: 'Grille' },
      { keys: ['N'], joiner: '', label: 'Mode nuit' },
      { keys: ['M'], joiner: '', label: 'Modèle' },
    ],
  },
  {
    title: 'Général',
    items: [
      { keys: ['Tab'], joiner: '', label: 'Naviguer entre les boutons' },
      { keys: ['Échap'], joiner: '', label: 'Fermer' },
      { keys: ['?'], joiner: '', label: "Afficher l'aide" },
    ],
  },
]
