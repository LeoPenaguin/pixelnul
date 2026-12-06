// Automated WCAG checks (axe-core), on both projects. They only see the DOM: what the canvas draws, the keyboard
// path and the announcements are covered by the other specs.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { open, signIn } from './accounts.js'

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  return results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }))
}

test('the board meets WCAG AA', async ({ page }) => {
  await open(page)
  expect(await violations(page)).toEqual([])
})

test('the palette meets WCAG AA', async ({ page, context }) => {
  await signIn(context, 'player')
  await open(page)
  await page.getByRole('button', { name: /^Couleurs, couleur actuelle/ }).click()
  await expect(page.getByRole('radio').first()).toBeVisible()
  expect(await violations(page)).toEqual([])
})
