import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import '../../app.css' // the dialog overlay needs its size to be clicked
import ReportBar from './ReportBar.svelte'
import ReportDialog from './ReportDialog.svelte'

describe('ReportDialog', () => {
  test('reports the drawing around the picked pixel, then thanks', async () => {
    const onsend = vi.fn(() => Promise.resolve<string | null>(null))
    const screen = await render(ReportDialog, { onsend })
    screen.component.open({ x: 3, y: -4 })
    await expect.element(screen.getByRole('heading', { name: 'Signaler un dessin' })).toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'Un bug sur le site' })).not.toBeInTheDocument()
    await expect.element(screen.getByText('Le dessin autour de 3, -4 sera montré à la modération.')).toBeVisible()
    await screen.getByRole('radio', { name: 'Informations personnelles' }).click()
    await screen.getByRole('textbox', { name: 'Précisions (facultatif)' }).fill('  un numéro  ')
    await screen.getByRole('button', { name: 'Envoyer' }).click()
    expect(onsend).toHaveBeenCalledWith(3, -4, 'personal', 'un numéro')
    await expect.element(screen.getByText("Merci, c'est envoyé : la modération va regarder.")).toBeVisible()
  })

  test('a bug needs a description, not a place nor a reason; a refusal is shown', async () => {
    const onsend = vi.fn(() => Promise.resolve<string | null>('Impossible pour le moment'))
    const screen = await render(ReportDialog, { onsend })
    screen.component.open({ x: 0, y: 0 }, true)
    await expect.element(screen.getByRole('heading', { name: 'Signaler un bug' })).toBeVisible()
    await expect.element(screen.getByRole('radio')).not.toBeInTheDocument()
    await expect.element(screen.getByText(/Le dessin autour/)).not.toBeInTheDocument()
    const description = screen.getByRole('textbox', { name: 'Description' })
    await expect.element(description).toBeRequired()
    await description.fill('la palette reste fermée')
    await screen.getByRole('button', { name: 'Envoyer' }).click()
    await expect.element(screen.getByRole('alert')).toHaveTextContent('Impossible pour le moment')
    await expect.element(description).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('ReportBar', () => {
  test('says where to click, and cancels', async () => {
    const props = { oncancel: vi.fn() }
    const screen = await render(ReportBar, props)
    await expect.element(screen.getByText('Clique sur le dessin à signaler.')).toBeVisible()
    await screen.getByRole('button', { name: 'Annuler' }).click()
    expect(props.oncancel).toHaveBeenCalledOnce()
  })
})
