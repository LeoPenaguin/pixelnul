import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-svelte'
import '../../app.css' // the dialog overlay needs its size to be clicked
import WelcomeDialog from './WelcomeDialog.svelte'

describe('WelcomeDialog', () => {
  test('greets by name and says what can be done, then closes on « Go ! »', async () => {
    const screen = await render(WelcomeDialog, { report: true })
    screen.component.open('Minou')
    await expect.element(screen.getByRole('heading', { name: 'Salut Minou !' })).toBeVisible()
    await expect.element(screen.getByText(/choisis une couleur, clique sur la toile/)).toBeVisible()
    await expect.element(screen.getByText(/suis un modèle pour reproduire une image/)).toBeVisible()
    await expect.element(screen.getByText(/Signale un dessin ou un bug/)).toBeVisible()
    await screen.getByRole('button', { name: 'Go !' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
  })

  test('skips what is not there: the name when signed out, reports', async () => {
    const screen = await render(WelcomeDialog, { report: false })
    screen.component.open('')
    await expect.element(screen.getByRole('heading', { name: 'Bienvenue !' })).toBeVisible()
    await expect.element(screen.getByText(/Un souci/)).not.toBeInTheDocument()
  })
})
