import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-svelte'
import '../../app.css' // the dialog overlay needs its size to be clicked
import WelcomeDialog from './WelcomeDialog.svelte'

describe('WelcomeDialog', () => {
  test("greets by name, says how to paint, then closes on « C'est parti ! »", async () => {
    const screen = await render(WelcomeDialog)
    screen.component.open('Minou')
    await expect.element(screen.getByRole('heading', { name: 'Salut Minou !' })).toBeVisible()
    await expect.element(screen.getByText(/^Choisis une couleur, clique sur la toile\.$/)).toBeVisible()
    await expect.element(screen.getByText(/^\? pour les raccourcis$/)).toBeVisible()
    await screen.getByRole('button', { name: "C'est parti !" }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('welcomes without a name when signed out', async () => {
    const screen = await render(WelcomeDialog)
    screen.component.open('')
    await expect.element(screen.getByRole('heading', { name: 'Bienvenue !' })).toBeVisible()
  })
})
