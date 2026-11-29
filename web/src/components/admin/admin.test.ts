import { describe, expect, test, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import type { Point, Rect } from '../../lib/engine/camera'
import '../../app.css' // the dialog overlay needs its size to be clicked
import AdminDialog from './AdminDialog.svelte'
import SelectionBar from './SelectionBar.svelte'
import StickerBar from './StickerBar.svelte'

describe('AdminDialog', () => {
  const report = { id: 'r1', x: 3, y: -4, reason: 'hate', comment: 'une croix', by: '', at: 0 }
  const props = () => ({
    now: 120_000,
    onreports: vi.fn(() => Promise.resolve([report, { ...report, id: 'r2', x: 9, comment: '', by: 'Minou' }])),
    ondismiss: vi.fn(() => Promise.resolve()),
    onjump: vi.fn(),
    onselect: vi.fn(),
    onban: vi.fn(() => Promise.resolve<string | null>(null)),
    onstamp: vi.fn(() => Promise.resolve<string | null>(null)),
    onstickers: vi.fn(),
    onreset: vi.fn(() => Promise.resolve<string | null>(null)),
    onwelcome: vi.fn(() => Promise.resolve<string | null>(null)),
  })

  test('lists the reports: goes to one, dismisses another', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await expect.element(screen.getByText('3, -4 · il y a 2 minutes · anonyme')).toBeVisible()
    await expect.element(screen.getByText('une croix')).toBeVisible()
    await expect.element(screen.getByText('9, -4 · il y a 2 minutes · Minou')).toBeVisible()
    await screen.getByRole('button', { name: 'Classer le signalement en 9, -4' }).click()
    expect(p.ondismiss).toHaveBeenCalledWith('r2')
    await expect.element(screen.getByText('Signalement classé')).toBeVisible()
    await expect.element(screen.getByText(/Minou/)).not.toBeInTheDocument()
    p.ondismiss.mockRejectedValueOnce(new Error('down'))
    await screen.getByRole('button', { name: 'Classer le signalement en 3, -4' }).click()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
    await screen.getByRole('button', { name: 'Voir 3, -4' }).click()
    expect(p.onjump).toHaveBeenCalledWith(3, -4)
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('says when there is no report, or when they cannot load', async () => {
    const p = props()
    p.onreports.mockResolvedValueOnce([])
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await expect.element(screen.getByText('Aucun signalement en attente.')).toBeVisible()
    screen.component.open()
    p.onreports.mockRejectedValueOnce(new Error('down'))
    screen.component.open()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
  })

  test('closes to select zones on the board', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Toile' }).click()
    await screen.getByRole('button', { name: 'Repeindre des zones' }).click()
    expect(p.onselect).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('lays an image centred on the chosen point, then says it is done or why not', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Toile' }).click()
    const file = new File(['x'], 'logo.png', { type: 'image/png' })
    await userEvent.upload(screen.getByLabelText('Image'), file)
    await screen.getByRole('spinbutton', { name: 'Centre en x' }).fill('-20')
    await screen.getByRole('spinbutton', { name: 'y' }).fill('7')
    await screen.getByRole('button', { name: 'Poser' }).click()
    expect(p.onstamp).toHaveBeenCalledWith(expect.objectContaining({ name: 'logo.png' }), -20, 7)
    await expect.element(screen.getByText('Image posée')).toBeVisible()
    await screen.getByRole('button', { name: "Poser l'accueil" }).click()
    expect(p.onwelcome).toHaveBeenCalledOnce()
    p.onstamp.mockResolvedValueOnce('Image illisible')
    await screen.getByRole('button', { name: 'Poser' }).click()
    await expect.element(screen.getByText('Image illisible')).toBeVisible()
  })

  test('closes to paste stickers on the board', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Toile' }).click()
    await screen.getByRole('button', { name: 'Coller des stickers' }).click()
    expect(p.onstickers).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('empties the board only once EFFACER is typed', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Effacer' }).click()
    const erase = screen.getByRole('button', { name: 'Effacer la toile' })
    const field = screen.getByRole('textbox', { name: 'Tape EFFACER pour confirmer' })
    await expect.element(erase).toBeDisabled()
    await field.fill('effacer')
    await expect.element(erase).toBeDisabled()
    await field.fill('EFFACER')
    await erase.click()
    expect(p.onreset).toHaveBeenCalledOnce()
    await expect.element(screen.getByText('Toile effacée')).toBeVisible()
    await expect.element(erase).toBeDisabled() // the word is asked again for the next time
    p.onreset.mockResolvedValueOnce('Impossible pour le moment')
    await field.fill('EFFACER')
    await erase.click()
    await expect.element(screen.getByText('Impossible pour le moment')).toBeVisible()
  })

  test('bans and unbans a pseudo, says when it is unknown', async () => {
    const p = props()
    const screen = await render(AdminDialog, p)
    screen.component.open()
    await screen.getByRole('tab', { name: 'Joueurs' }).click()
    const unban = screen.getByRole('button', { name: 'Débannir' })
    await expect.element(unban).toBeDisabled()
    await screen.getByRole('textbox', { name: 'Pseudo' }).fill(' Kevin ')
    await screen.getByRole('button', { name: 'Bannir' }).click()
    expect(p.onban).toHaveBeenCalledWith('Kevin', true)
    await expect.element(screen.getByText('Kevin : compte banni')).toBeVisible()
    await unban.click()
    expect(p.onban).toHaveBeenCalledWith('Kevin', false)
    await expect.element(screen.getByText('Kevin : bannissement levé')).toBeVisible()
    p.onban.mockResolvedValueOnce('aucun compte avec ce pseudo')
    await screen.getByRole('button', { name: 'Bannir' }).click()
    await expect.element(screen.getByText('aucun compte avec ce pseudo')).toBeVisible()
  })
})

describe('SelectionBar', () => {
  const props = () => ({
    rects: [] as Rect[],
    corner: null as Point | null,
    colorName: 'Noir',
    onfill: vi.fn(() => Promise.resolve<string | null>(null)),
    onclear: vi.fn(),
    ondone: vi.fn(),
  })

  test('says how to draw, then the pending corner, then what is selected', async () => {
    const screen = await render(SelectionBar, props())
    await expect.element(screen.getByText(/Glisse sur la toile/)).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Remplir en Noir' })).toBeDisabled()
    await expect.element(screen.getByRole('button', { name: 'Tout effacer' })).toBeDisabled()
    await screen.rerender({ corner: { x: 2, y: -1 } })
    await expect.element(screen.getByText('Premier coin en 2, -1 : choisis le coin opposé')).toBeVisible()
    await screen.rerender({
      corner: null,
      rects: [
        { x0: 0, y0: 0, x1: 1, y1: 1 },
        { x0: 5, y0: 5, x1: 5, y1: 5 },
      ],
    })
    await expect.element(screen.getByText('2 zones · 5 pixels')).toBeVisible()
  })

  test('fills, clears and stops', async () => {
    const p = { ...props(), rects: [{ x0: 0, y0: 0, x1: 0, y1: 0 }] }
    const screen = await render(SelectionBar, p)
    await screen.getByRole('button', { name: 'Remplir en Noir' }).click()
    expect(p.onfill).toHaveBeenCalledOnce()
    await expect.element(screen.getByText('Zones repeintes')).toBeVisible()
    p.onfill.mockResolvedValueOnce('Trop grand : 65 536 pixels au plus')
    await screen.getByRole('button', { name: 'Remplir en Noir' }).click()
    await expect.element(screen.getByText('Trop grand : 65 536 pixels au plus')).toBeVisible()
    await screen.getByRole('button', { name: 'Tout effacer' }).click()
    await screen.getByRole('button', { name: 'Terminer' }).click()
    expect(p.onclear).toHaveBeenCalledOnce()
    expect(p.ondone).toHaveBeenCalledOnce()
  })
})

describe('StickerBar', () => {
  test('shows every sticker, the picked one pressed; picks another, says what happened, stops', async () => {
    const props = { picked: 0, status: 'Chat collé en 1, 2', onpick: vi.fn(), ondone: vi.fn() }
    const screen = await render(StickerBar, props)
    await expect.element(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-pressed', 'true')
    await expect.element(screen.getByRole('button', { name: 'Aubergine' })).toHaveAttribute('aria-pressed', 'false')
    await expect.element(screen.getByRole('status')).toHaveTextContent('Chat collé en 1, 2')
    await screen.getByRole('button', { name: 'Étoile' }).click()
    expect(props.onpick).toHaveBeenCalledWith(2)
    await screen.getByRole('button', { name: 'Terminer' }).click()
    expect(props.ondone).toHaveBeenCalledOnce()
  })
})
