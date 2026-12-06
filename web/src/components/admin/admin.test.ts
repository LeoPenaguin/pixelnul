import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import type { Point, Rect } from '../../lib/engine/camera'
import '../../app.css' // the dialog overlay needs its size to be clicked
import AdminDialog from './AdminDialog.svelte'
import SelectionBar from './SelectionBar.svelte'

describe('AdminDialog', () => {
  const report = { id: 'r1', x: 3, y: -4, reason: 'hate', comment: 'une croix', by: '', at: 0 }
  const props = () => ({
    now: 120_000,
    onreports: vi.fn(() => Promise.resolve([report, { ...report, id: 'r2', x: 9, comment: '', by: 'Minou' }])),
    ondismiss: vi.fn(() => Promise.resolve()),
    onjump: vi.fn(),
    onselect: vi.fn(),
    onban: vi.fn(() => Promise.resolve<string | null>(null)),
    onwelcome: vi.fn(() => Promise.resolve<string | null>(null)),
  })

  test('lists the reports: goes to one, dismisses another', async () => {
    const testProps = props()
    const screen = await render(AdminDialog, testProps)
    screen.component.open()
    await expect.element(screen.getByText('3, -4 · il y a 2 min · anonyme')).toBeVisible()
    await expect.element(screen.getByText('une croix')).toBeVisible()
    await expect.element(screen.getByText('9, -4 · il y a 2 min · Minou')).toBeVisible()
    await screen.getByRole('button', { name: 'Classer le signalement en 9, -4' }).click()
    expect(testProps.ondismiss).toHaveBeenCalledWith('r2')
    await expect.element(screen.getByText('Signalement classé')).toBeVisible()
    await expect.element(screen.getByText(/Minou/)).not.toBeInTheDocument()
    testProps.ondismiss.mockRejectedValueOnce(new Error('down'))
    await screen.getByRole('button', { name: 'Classer le signalement en 3, -4' }).click()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
    await screen.getByRole('button', { name: 'Voir 3, -4' }).click()
    expect(testProps.onjump).toHaveBeenCalledWith(3, -4)
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('says when there is no report, or when they cannot load', async () => {
    const testProps = props()
    testProps.onreports.mockResolvedValueOnce([])
    const screen = await render(AdminDialog, testProps)
    screen.component.open()
    await expect.element(screen.getByText('Aucun signalement en attente.')).toBeVisible()
    screen.component.open()
    testProps.onreports.mockRejectedValueOnce(new Error('down'))
    screen.component.open()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
  })

  test('closes to select zones on the board', async () => {
    const testProps = props()
    const screen = await render(AdminDialog, testProps)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Toile' }).click()
    await screen.getByRole('button', { name: 'Repeindre ou effacer des zones' }).click()
    expect(testProps.onselect).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('lays the welcome image back, then says it is done or why not', async () => {
    const testProps = props()
    const screen = await render(AdminDialog, testProps)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Toile' }).click()
    await screen.getByRole('button', { name: "Poser l'accueil" }).click()
    expect(testProps.onwelcome).toHaveBeenCalledOnce()
    await expect.element(screen.getByText('Accueil posé')).toBeVisible()
    testProps.onwelcome.mockResolvedValueOnce('Impossible pour le moment')
    await screen.getByRole('button', { name: "Poser l'accueil" }).click()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
  })

  test('bans and unbans a pseudo, says when it is unknown', async () => {
    const testProps = props()
    const screen = await render(AdminDialog, testProps)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Joueurs' }).click()
    const unban = screen.getByRole('button', { name: 'Débannir' })
    await expect.element(unban).toBeDisabled()
    await screen.getByRole('textbox', { name: 'Pseudo' }).fill(' Kevin ')
    await screen.getByRole('button', { name: 'Bannir' }).click()
    expect(testProps.onban).toHaveBeenCalledWith('Kevin', true)
    await expect.element(screen.getByText('Kevin : compte banni')).toBeVisible()
    await unban.click()
    expect(testProps.onban).toHaveBeenCalledWith('Kevin', false)
    await expect.element(screen.getByText('Kevin : bannissement levé')).toBeVisible()
    testProps.onban.mockResolvedValueOnce('Aucun compte avec ce pseudo')
    await screen.getByRole('button', { name: 'Bannir' }).click()
    await expect.element(screen.getByText('Aucun compte avec ce pseudo')).toBeVisible()
  })
})

describe('SelectionBar', () => {
  const props = () => ({
    rects: [] as Rect[],
    corner: null as Point | null,
    colorName: 'Noir',
    onfill: vi.fn(() => Promise.resolve<string | null>(null)),
    onerase: vi.fn(() => Promise.resolve<string | null>(null)),
    onclear: vi.fn(),
    ondone: vi.fn(),
  })

  test('says how to draw, then the pending corner, then what is selected', async () => {
    const screen = await render(SelectionBar, props())
    await expect.element(screen.getByText(/Glisser sur la toile/)).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Remplir en Noir' })).toBeDisabled()
    await expect.element(screen.getByRole('button', { name: 'Retirer les zones' })).toBeDisabled()
    await screen.rerender({ corner: { x: 2, y: -1 } })
    await expect.element(screen.getByText('Premier coin en 2, -1 : choisir le coin opposé')).toBeVisible()
    await screen.rerender({
      corner: null,
      rects: [
        { x0: 0, y0: 0, x1: 1, y1: 1 },
        { x0: 5, y0: 5, x1: 5, y1: 5 },
      ],
    })
    await expect.element(screen.getByText('2 zones · 5 pixels')).toBeVisible()
  })

  test('fills, erases, clears and stops', async () => {
    const testProps = { ...props(), rects: [{ x0: 0, y0: 0, x1: 0, y1: 0 }] }
    const screen = await render(SelectionBar, testProps)
    await screen.getByRole('button', { name: 'Remplir en Noir' }).click()
    expect(testProps.onfill).toHaveBeenCalledOnce()
    await expect.element(screen.getByText('Zones repeintes')).toBeVisible()
    testProps.onfill.mockResolvedValueOnce('Trop grand : 65 536 pixels au plus')
    await screen.getByRole('button', { name: 'Remplir en Noir' }).click()
    await expect.element(screen.getByText('Trop grand : 65 536 pixels au plus')).toBeVisible()
    await screen.getByRole('button', { name: 'Effacer', exact: true }).click()
    expect(testProps.onerase).toHaveBeenCalledOnce()
    await expect.element(screen.getByText('Zones effacées')).toBeVisible()
    await screen.getByRole('button', { name: 'Retirer les zones' }).click()
    await screen.getByRole('button', { name: 'Fermer' }).click()
    expect(testProps.onclear).toHaveBeenCalledOnce()
    expect(testProps.ondone).toHaveBeenCalledOnce()
  })
})
