import { describe, expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import type { Stats } from '../lib/api'
import { PSEUDO_RULE } from '../lib/pseudo'
import { config, stubFetch } from '../test/fakes'
import '../app.css' // the dialog overlay needs its size to be clicked
import AboutDialog from './AboutDialog.svelte'
import AccountDialog from './AccountDialog.svelte'
import DownloadDialog from './DownloadDialog.svelte'
import HelpDialog from './HelpDialog.svelte'
import NavControls from './NavControls.svelte'
import PixelPanel from './PixelPanel.svelte'
import ServerDown from './ServerDown.svelte'
import PixelCat from './shared/PixelCat.svelte'
import SitePanel from './SitePanel.svelte'
import StatsDialog from './StatsDialog.svelte'
import { VERSION } from '$lib/version'

describe('NavControls', () => {
  test('each button calls its action', async () => {
    const props = {
      onzoomin: vi.fn(),
      onzoomout: vi.fn(),
      onrecenter: vi.fn(),
      ongrid: vi.fn(),
      onnight: vi.fn(),
      ondownload: vi.fn(),
      onhelp: vi.fn(),
      onreport: vi.fn(),
      onbug: vi.fn(),
    }
    const screen = await render(NavControls, { ...props, grid: true, night: false })
    await expect.element(screen.getByRole('button', { name: 'Grille' })).toHaveAttribute('aria-pressed', 'true')
    await screen.getByRole('button', { name: 'Grille' }).click()
    await expect.element(screen.getByRole('button', { name: 'Mode nuit' })).toHaveAttribute('aria-pressed', 'false')
    await screen.getByRole('button', { name: 'Mode nuit' }).click()
    await screen.getByRole('button', { name: 'Zoomer' }).click()
    await screen.getByRole('button', { name: 'Dézoomer' }).click()
    await screen.getByRole('button', { name: 'Recentrer sur 0, 0' }).click()
    await screen.getByRole('button', { name: "Télécharger l'image" }).click()
    await screen.getByRole('button', { name: 'Raccourcis clavier' }).click()
    await screen.getByRole('button', { name: 'Signaler un dessin' }).click()
    await screen.getByRole('button', { name: 'Signaler un bug' }).click()
    for (const fn of Object.values(props)) expect(fn).toHaveBeenCalledOnce()
  })

  test('shows the label and shortcut of a focused button', async () => {
    const screen = await render(NavControls, {
      onzoomin: vi.fn(),
      onzoomout: vi.fn(),
      onrecenter: vi.fn(),
      grid: false,
      ongrid: vi.fn(),
      night: false,
      onnight: vi.fn(),
      ondownload: vi.fn(),
      onhelp: vi.fn(),
      onreport: vi.fn(),
      onbug: vi.fn(),
    })
    const tips = {
      Zoomer: 'Zoomer (+)',
      Dézoomer: 'Dézoomer (-)',
      'Recentrer sur 0, 0': 'Recentrer sur 0, 0 (0)',
      Grille: 'Grille (G)',
      'Mode nuit': 'Mode nuit (N)',
      'Signaler un dessin': 'Signaler un dessin',
      'Signaler un bug': 'Signaler un bug',
      'Raccourcis clavier': 'Raccourcis clavier (?)',
    }
    for (const [name, description] of Object.entries(tips)) {
      const button = screen.getByRole('button', { name })
      button.element().focus()
      await expect.element(button).toHaveAccessibleDescription(description)
    }
  })
})

describe('HelpDialog', () => {
  test('opens, closes with the button, Escape or a click outside', async () => {
    const screen = await render(HelpDialog)
    const dialog = page.getByRole('dialog')
    await expect.element(dialog).not.toBeInTheDocument()
    screen.component.open()
    await expect.element(page.getByRole('heading', { name: 'Raccourcis clavier' })).toBeVisible()
    await expect.element(page.getByRole('heading', { name: 'Se déplacer' })).toBeVisible()
    await expect.element(page.getByText('Aller 10 pixels plus loin')).toBeVisible()
    await page.getByRole('button', { name: 'Fermer' }).click()
    await expect.element(dialog).not.toBeInTheDocument()

    screen.component.open()
    await expect.element(dialog).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()

    screen.component.open()
    await page.getByRole('heading', { name: 'Raccourcis clavier' }).click() // inside the dialog: stays open
    await expect.element(dialog).toBeVisible()
    const overlay = document.querySelector<HTMLElement>('[data-slot=dialog-overlay]')!
    await userEvent.click(overlay, { position: { x: 5, y: 5 } }) // outside
    await expect.element(dialog).not.toBeInTheDocument()
  })
})

describe('PixelPanel', () => {
  const base = { position: { x: 3, y: -4 }, info: null, color: null, now: 100_000 }

  test('shows the coordinates', async () => {
    const screen = await render(PixelPanel, base)
    await expect.element(screen.getByText('-4')).toBeVisible()
    await screen.rerender({ position: { x: 7, y: 8 } })
    await expect.element(screen.getByText('8')).toBeVisible()
  })

  test('shows the colour and the history', async () => {
    const screen = await render(PixelPanel, {
      ...base,
      color: '#000000',
      info: { x: 3, y: -4, c: 5, changes: 3, lastChange: 100_000 - 120_000, by: 'Minou' },
    })
    await expect.element(screen.getByText('Noir')).toBeVisible()
    await expect.element(screen.getByText('il y a 2 min par Minou')).toBeVisible()
    await screen.rerender({ info: { x: 3, y: -4, c: 5, changes: 1, lastChange: 40_000, by: null } })
    await expect.element(screen.getByText('il y a 1 min', { exact: true })).toBeVisible()
    await screen.rerender({ color: null }) // colour not known (yet): no name, no swatch
    await expect.element(screen.getByText('Noir')).not.toBeInTheDocument()
    expect(screen.container.querySelector('i')).toBeNull()
    await screen.rerender({ color: '#000000' })
    await screen.rerender({ info: { x: 3, y: -4, c: 5, changes: 0, lastChange: null, by: null } })
    await expect.element(screen.getByText('Posé avant le suivi des changements')).toBeVisible()
    await screen.rerender({ color: '#FFFFFF', info: { x: 3, y: -4, c: 0, changes: 0, lastChange: null, by: null } })
    await expect.element(screen.getByText('Jamais posé')).toBeVisible()
  })

  test('shows the colour the template wants there, or that the pixel has it', async () => {
    const screen = await render(PixelPanel, { ...base, wanted: '#E52521' })
    await expect.element(screen.getByText('modèle :')).toBeInTheDocument()
    await expect.element(screen.getByText('Rouge')).toBeVisible()
    await screen.rerender({ color: '#E52521' })
    await expect.element(screen.getByText('conforme au modèle')).toBeInTheDocument()
    await expect.element(screen.getByText('modèle :')).not.toBeInTheDocument()
    await screen.rerender({ wanted: null })
    await expect.element(screen.getByText('conforme au modèle')).not.toBeInTheDocument()
  })
})

describe('PixelCat', () => {
  test.each(['idle', 'lost', 'scared'] as const)('draws the %s mood over the cat', async (mood) => {
    const screen = await render(PixelCat, { mood, size: 40 })
    const cat = screen.container.querySelector('.cat')
    expect(cat?.classList.contains(mood)).toBe(true)
    expect(cat?.getAttribute('aria-hidden')).toBe('true')
    expect(cat?.querySelectorAll('svg path').length).toBeGreaterThan(0)
  })

  test('is idle and 64 px by default', async () => {
    const screen = await render(PixelCat)
    expect(screen.container.querySelector('.cat.idle img')?.getAttribute('width')).toBe('64')
  })
})

describe('ServerDown', () => {
  test('explains the outage and that the app retries on its own', async () => {
    const screen = await render(ServerDown)
    const alert = screen.getByRole('alert')
    await expect.element(alert.getByRole('heading', { name: 'Petit souci technique' })).toBeVisible()
    await expect.element(alert.getByText(/pas besoin de recharger\./)).toBeVisible()
  })
})

describe('SitePanel', () => {
  test('shows the site name and opens the about dialog and the stats', async () => {
    const onabout = vi.fn()
    const onstats = vi.fn()
    const screen = await render(SitePanel, {
      onabout,
      onstats,
      auth: false,
      user: null,
      onaccount: vi.fn(),
      onadmin: vi.fn(),
    })
    await expect.element(screen.getByText('pixelnul')).toBeInTheDocument()
    await expect.element(screen.getByRole('link', { name: 'Faire un don' })).not.toBeInTheDocument() // no donation page yet
    await screen.getByRole('button', { name: 'À propos' }).click()
    expect(onabout).toHaveBeenCalledOnce()
    await screen.getByRole('button', { name: 'Stats' }).click()
    expect(onstats).toHaveBeenCalledOnce()
  })

  test('sign-in on: a sign-in button, then the pseudo once signed in', async () => {
    const onaccount = vi.fn()
    const props = { onabout: vi.fn(), onstats: vi.fn(), auth: true, onaccount, onadmin: vi.fn() }
    const screen = await render(SitePanel, { ...props, user: null })
    await screen.getByRole('button', { name: 'Se connecter' }).click()
    expect(onaccount).toHaveBeenCalledOnce()
    await screen.rerender({ ...props, user: { id: 'u1', pseudo: '', admin: false, banned: false, provider: 'google' } })
    await expect.element(screen.getByRole('button', { name: 'Mon compte : pseudo à choisir' })).toBeVisible()
    await screen.rerender({
      ...props,
      user: { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'google' },
    })
    await expect.element(screen.getByRole('button', { name: 'Mon compte : Minou' })).toHaveTextContent('Minou')
    await expect.element(screen.getByRole('button', { name: 'Modération' })).not.toBeInTheDocument()
  })

  test('an admin gets a moderation button', async () => {
    const onadmin = vi.fn()
    const user = { id: 'u1', pseudo: 'Modo', admin: true, banned: false, provider: 'google' }
    const screen = await render(SitePanel, {
      onabout: vi.fn(),
      onstats: vi.fn(),
      auth: true,
      user,
      onaccount: vi.fn(),
      onadmin,
    })
    await screen.getByRole('button', { name: 'Modération' }).click()
    expect(onadmin).toHaveBeenCalledOnce()
  })
})

describe('AccountDialog', () => {
  const props = () => ({
    providers: ['google'],
    onsave: vi.fn(() => Promise.resolve<string | null>(null)),
    onsignout: vi.fn(() => Promise.resolve()),
    ondelete: vi.fn(() => Promise.resolve()),
  })

  test('signed out: explains and links to each provider, in order', async () => {
    const screen = await render(AccountDialog, { ...props(), user: null, providers: ['discord', 'unknown', 'google'] })
    screen.component.open()
    await expect.element(screen.getByRole('heading', { name: 'Se connecter' })).toBeVisible()
    const links = screen.getByRole('link').elements()
    expect(links.map((link) => [link.textContent.trim(), link.getAttribute('href')])).toEqual([
      ['Continuer avec Discord', '/api/auth/discord/login'],
      ['Continuer avec Google', '/api/auth/google/login'],
    ])
  })

  test('first sign-in: the pseudo is chosen, a refusal says why', async () => {
    const testProps = props()
    testProps.onsave.mockResolvedValueOnce('Ce pseudo est déjà pris')
    const screen = await render(AccountDialog, {
      ...testProps,
      user: { id: 'u1', pseudo: '', admin: false, banned: false, provider: 'google' },
    })
    screen.component.open()
    await expect.element(screen.getByRole('heading', { name: 'Choisis ton pseudo' })).toBeVisible()
    const input = screen.getByRole('textbox', { name: 'Pseudo' })
    await expect.element(input).toHaveFocus()
    await input.fill(' Minou ')
    await screen.getByRole('button', { name: 'Enregistrer' }).click()
    expect(testProps.onsave).toHaveBeenCalledWith('Minou')
    await expect.element(screen.getByRole('alert')).toHaveTextContent('Ce pseudo est déjà pris')
    await expect.element(input).toHaveAttribute('aria-invalid', 'true')
    await screen.getByRole('button', { name: 'Enregistrer' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('signed in: signs out, or deletes after a confirmation', async () => {
    const testProps = props()
    const screen = await render(AccountDialog, {
      ...testProps,
      user: { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'google' },
    })
    screen.component.open()
    const input = screen.getByRole('textbox', { name: 'Pseudo' })
    const save = screen.getByRole('button', { name: 'Enregistrer' })
    await expect.element(input).toHaveValue('Minou')
    await expect.element(input).toHaveAccessibleDescription(/^3 à 20 lettres ou chiffres\. Unique.* réservés/)
    await expect.element(save).toBeDisabled() // unchanged
    await input.fill('ab')
    await expect.element(input).toHaveAccessibleDescription(new RegExp(`^${PSEUDO_RULE}`)) // the same rule, now in red
    await expect.element(save).toBeDisabled()
    await input.fill('Minette')
    await expect.element(save).toBeEnabled()
    await input.fill('Minou')
    await expect.element(screen.getByText('Connecté avec Google')).toBeVisible()
    await screen.rerender({ user: { id: 'u1', pseudo: 'Minou', admin: false, banned: false, provider: 'gone' } })
    await expect.element(screen.getByText(/Connecté avec/)).not.toBeInTheDocument()
    await screen.getByRole('button', { name: 'Se déconnecter' }).click()
    expect(testProps.onsignout).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()

    screen.component.open()
    const remove = screen.getByRole('button', { name: 'Supprimer mon compte' })
    await remove.click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Supprimer ton compte ? Ton pseudo disparaît. Tes pixels restent sur la toile, sans nom.')
    await expect.element(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus() // the safe choice
    await screen.getByRole('button', { name: 'Annuler' }).click()
    await expect.element(remove).toHaveFocus() // back where it was
    await remove.click()
    await screen.getByRole('button', { name: 'Supprimer', exact: true }).click()
    expect(testProps.ondelete).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('AboutDialog', () => {
  test('opens on the site rules with a link to the code', async () => {
    const screen = await render(AboutDialog, { onwelcome: vi.fn() })
    screen.component.open()
    await expect.element(screen.getByRole('heading', { name: 'À propos' })).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Code source sur GitHub' }))
      .toHaveAttribute('href', 'https://github.com/LeoPenaguin/pixelnul')
  })

  test('links to the Instagram account', async () => {
    const screen = await render(AboutDialog, { onwelcome: vi.fn() })
    screen.component.open()
    await expect
      .element(screen.getByRole('link', { name: 'pixelnul sur Instagram' }))
      .toHaveAttribute('href', 'https://www.instagram.com/pixelnul')
  })

  test('links to the donation page', async () => {
    const screen = await render(AboutDialog, { onwelcome: vi.fn() })
    screen.component.open()
    await expect
      .element(screen.getByRole('link', { name: 'Offrir un café sur Ko-fi' }))
      .toHaveAttribute('href', 'https://ko-fi.com/pixelnul')
  })

  test('links its version to the release notes', async () => {
    const screen = await render(AboutDialog, { onwelcome: vi.fn() })
    screen.component.open()
    await expect
      .element(screen.getByRole('link', { name: `Version ${VERSION}` }))
      .toHaveAttribute('href', `https://github.com/LeoPenaguin/pixelnul/releases/tag/v${VERSION}`)
  })

  test('closes to replay the welcome tour', async () => {
    const onwelcome = vi.fn()
    const screen = await render(AboutDialog, { onwelcome })
    screen.component.open()
    await screen.getByRole('button', { name: 'Revoir la présentation' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
    expect(onwelcome).toHaveBeenCalledOnce()
  })
})

describe('DownloadDialog', () => {
  test('downloads in the chosen format and size, says when it is busy or failed', async () => {
    let finish = (): void => undefined
    const ondownload = vi.fn<(scale: number) => Promise<void>>(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const screen = await render(DownloadDialog, { width: 640, height: 360, ondownload })
    screen.component.open()
    // Each option says the image size it gives.
    await expect.element(screen.getByRole('radio', { name: '×1 640 × 360' })).toBeChecked()
    const x3 = screen.getByRole('radio', { name: '×3 1920 × 1080' })
    await x3.click()
    await x3.click() // the chosen option again: stays chosen
    const button = screen.getByRole('button', { name: 'Télécharger · 1920 × 1080' })
    const status = screen.getByRole('status')
    await button.click()
    expect(ondownload).toHaveBeenCalledWith(3)
    await expect.element(status).toHaveTextContent("Préparation de l'image…")
    await expect.element(button).toBeDisabled()
    finish()
    await expect.element(button).toBeEnabled()
    await expect.element(status).toBeEmptyDOMElement()

    ondownload.mockRejectedValueOnce(new Error('offline'))
    await button.click()
    await expect.element(status).toHaveTextContent('Échec du téléchargement, réessaie dans un instant.')
    screen.component.open() // reopening clears the error
    await expect.element(status).toBeEmptyDOMElement()
  })
})

describe('StatsDialog', () => {
  const colors = config.palette.flat() // white, black, red, blue, green
  const stats: Stats = {
    placed: 1234,
    painted: 5,
    pixels: 921_600,
    hottest: { x: -4, y: 7, changes: 12, c: 2 },
    colors: [900_000, 30, 10, 0, 60],
    top: [
      { pseudo: 'Minou', n: 12 },
      { pseudo: 'Pixel', n: 1 },
    ],
  }

  test('shows the figures, the colours and jumps to the hottest pixel', async () => {
    let answer = () => Response.json(stats)
    stubFetch({ '/api/stats': () => answer() })
    const onjump = vi.fn()
    const screen = await render(StatsDialog, { colors, onjump })
    await screen.component.open()
    await expect.element(screen.getByText('1 234', { exact: true })).toBeVisible()
    await expect.element(screen.getByText('< 0,1 %')).toBeVisible() // 5 of 921,600 painted: not "0 %"
    await expect.element(screen.getByText('de pixels pas nuls')).toBeVisible()
    // Largest first, white left out, empty colours too; each segment of the bar named.
    expect([...document.querySelectorAll('.colors li')].map((item) => item.textContent.trim())).toEqual([
      'Vert 60 %',
      'Noir 30 %',
      'Rouge 10 %',
    ])
    const stack = screen.getByRole('group', { name: 'Répartition des couleurs' })
    await expect.element(stack.getByRole('img', { name: 'Vert 60 %' })).toBeVisible()
    await expect.element(stack.getByRole('img', { name: 'Rouge 10 %' })).toBeVisible()
    expect([...document.querySelectorAll('.top li')].map((item) => item.textContent)).toEqual([
      '1 Minou 12 pixels',
      '2 Pixel 1 pixel',
    ])
    await expect.element(screen.getByText('-4, 7 · changé 12 fois')).toBeVisible()
    await screen.getByRole('button', { name: 'Y aller' }).click()
    expect(onjump).toHaveBeenCalledWith(-4, 7)
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument() // closed

    // An empty board.
    answer = () =>
      Response.json({
        ...stats,
        placed: 0,
        painted: 0,
        hottest: null,
        colors: [921_600, 0, 0, 0, 0],
        top: [],
      })
    await screen.component.open()
    await expect.element(screen.getByText("Aucun pixel posé pour l'instant.")).toBeVisible()
    await expect.element(screen.getByText('0 %', { exact: true })).toBeVisible()
    await expect.element(screen.getByText('Pixel le plus disputé')).not.toBeInTheDocument()
    await expect.element(screen.getByText('Top du jour')).not.toBeInTheDocument()

    answer = () => new Response('', { status: 500 })
    await screen.component.open()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Impossible de charger les statistiques pour le moment.')
  })

  test('says it is loading until the figures arrive', async () => {
    stubFetch({ '/api/stats': () => new Promise<Response>(() => undefined) })
    const screen = await render(StatsDialog, { colors, onjump: vi.fn() })
    void screen.component.open()
    await expect.element(screen.getByRole('status')).toHaveTextContent('Chargement…')
  })
})
