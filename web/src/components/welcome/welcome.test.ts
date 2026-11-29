import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { config } from '../../test/fakes'
import '../../app.css' // the dialog overlay needs its size to be clicked
import WelcomeDialog from './WelcomeDialog.svelte'

describe('WelcomeDialog', () => {
  const props = { quota: { burst: 3, refillMs: 30_000 }, rows: config.palette, color: 1, report: true }
  const scene = (selector: string) => document.querySelector(`.scene ${selector}`)
  // Reduced motion: each step plays to its end at once.
  const still = () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  }
  afterEach(() => vi.unstubAllGlobals())

  test('tours the steps back and forth, the scene a picture only', async () => {
    const screen = await render(WelcomeDialog, props)
    screen.component.open('Minou')
    await expect.element(screen.getByRole('heading', { name: 'Choisis ta couleur' })).toBeVisible()
    await expect.element(screen.getByText('Salut Minou !')).toBeVisible()
    await expect.element(screen.getByText(/ce sont tes pixels : elle se recharge toute seule/)).toBeVisible()
    await expect.element(screen.getByText('1 / 3')).toBeVisible()
    expect(document.querySelector('.scene')?.getAttribute('aria-hidden')).toBe('true') // the text says it all
    await expect.element(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled()

    await screen.getByRole('button', { name: 'Suivant' }).click() // mid-step: the next one takes over
    await expect.element(screen.getByRole('heading', { name: 'Les outils' })).toBeVisible()
    await expect.element(screen.getByText(/et quelques autres à découvrir/)).toBeVisible()
    await expect.element(screen.getByText('Salut Minou !')).not.toBeVisible() // kept for the height, hidden
    await screen.getByRole('button', { name: 'Précédent' }).click()
    await expect.element(screen.getByText('1 / 3')).toBeVisible()
    await screen.getByRole('button', { name: 'Suivant' }).click()
    await screen.getByRole('button', { name: 'Suivant' }).click()
    await expect.element(screen.getByRole('heading', { name: 'Un souci ?' })).toBeVisible()
    await expect.element(screen.getByText(/puis un clic sur le dessin/)).toBeVisible()
    await vi.waitFor(() => {
      expect(document.querySelector('.scene [aria-label="Signaler"]')).not.toBeNull() // the flag tapped
    })
    const stage = document.querySelector<HTMLElement>('.stage')
    if (stage) stage.inert = false // were it not inert, its buttons would still do nothing
    document.querySelector<HTMLElement>('.scene [aria-label="Signaler"] button')?.click()
    await vi.waitFor(
      () => {
        expect(document.querySelector('.scene .thumb')).not.toBeNull() // played to the end: thumbs up
      },
      { timeout: 5000 },
    )
    await screen.getByRole('button', { name: 'Go !' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()

    screen.component.open('Matou') // again: back to the first step
    await expect.element(screen.getByText('Salut Matou !')).toBeVisible()
  })

  test('the cat paints in the most vivid colour, then zooms, shows the grid, flags, each time a thumbs up', async () => {
    still()
    const screen = await render(WelcomeDialog, props)
    screen.component.open('Minou')
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.scene .painted')).toHaveLength(3)
      expect(scene('.thumb')).not.toBeNull()
    })
    expect(scene('.tool')?.getAttribute('aria-label')).toBe('Couleurs, couleur actuelle : Bleu')
    expect(scene('#palette-panel')).toBeNull() // closed once the colour is picked
    expect(scene('[aria-label="Grille"]')?.getAttribute('aria-pressed')).toBe('false')

    await screen.getByRole('button', { name: 'Suivant' }).click()
    await vi.waitFor(() => {
      expect(scene('[aria-label="Grille"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(scene('.thumb')).not.toBeNull()
    })
    expect(document.querySelectorAll('.scene .painted')).toHaveLength(3) // the first step stays done
    expect(scene('.zoomed')).toBeNull() // zoomed in, then out

    await screen.getByRole('button', { name: 'Suivant' }).click()
    await vi.waitFor(() => {
      expect(scene('.thumb')).not.toBeNull()
    })
    expect(scene('[aria-label="Signaler"]')).toBeNull() // the drawing was picked: the report bar is gone
  })

  test('skips what is not there: gauge, reports, the name when signed out, the palette before it loads', async () => {
    still()
    const screen = await render(WelcomeDialog, { quota: null, rows: [], color: 0, report: false })
    screen.component.open('')
    await expect.element(screen.getByText(/Salut/)).not.toBeInTheDocument() // signed out: no name
    await expect.element(screen.getByText(/La jauge/)).not.toBeInTheDocument()
    await expect.element(screen.getByText('1 / 2')).toBeVisible()
    await vi.waitFor(() => {
      expect(scene('.thumb')).not.toBeNull()
    })
    expect(scene('.tool')).toBeNull() // no toolbar before the palette loads
    expect(scene('[aria-label="Signaler un dessin"]')).toBeNull()
    await screen.getByRole('button', { name: 'Suivant' }).click()
    await screen.getByRole('button', { name: 'Go !' }).click() // no flag step
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()

    const loaded = await render(WelcomeDialog, { quota: null, rows: config.palette, color: 0, report: false })
    loaded.component.open('')
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.scene .painted')).toHaveLength(3)
    })
    expect(scene('.tool')).not.toBeNull()
    expect(scene('.quota')).toBeNull() // no limit: no gauge, nothing to refill
  })
})
