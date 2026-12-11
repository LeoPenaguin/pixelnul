// Keyboard and mouse, signed in as a player (painting needs an account).
import { expect, test, type Page } from '@playwright/test'
import { open, signIn, whitePixel } from './accounts.js'

test.beforeEach(async ({ context }) => {
  await signIn(context, 'player')
})

/** Moves the keyboard cursor from the view centre (0, 0 on a fresh page) to a pixel. */
async function cursorTo(page: Page, { x, y }: { x: number; y: number }) {
  await page.getByRole('application', { name: 'Toile de pixels' }).focus()
  await page.keyboard.press('Enter') // first press: shows the cursor at the centre
  for (const [step, key] of [
    [x, x < 0 ? 'ArrowLeft' : 'ArrowRight'],
    [y, y < 0 ? 'ArrowUp' : 'ArrowDown'],
  ] as const) {
    const distance = Math.abs(step)
    for (let i = 0; i < Math.floor(distance / 10); i++) await page.keyboard.press(`Shift+${key}`)
    for (let i = 0; i < distance % 10; i++) await page.keyboard.press(key)
  }
}

test('painting with the keyboard: stored and broadcast', async ({ page, browser }) => {
  const before = await whitePixel(page.request)
  const target = { x: before.x, y: before.y }
  await open(page)

  // A second player looks at the same pixel.
  const other = await browser.newPage()
  await open(other)
  await cursorTo(other, target)
  await expect(other.locator('[aria-live]')).toHaveText(new RegExp(`^${String(target.x)}, ${String(target.y)} : Blanc`))

  await page.bringToFront()
  await cursorTo(page, target)
  await page.keyboard.press('Space')
  await expect(page.locator('[aria-live]')).toHaveText(new RegExp(`posé en ${String(target.x)}, ${String(target.y)}$`))

  const response = await page.request.get(`/api/boards/main/pixels/${String(target.x)}/${String(target.y)}`)
  expect(await response.json()).toMatchObject({ ...target, changes: before.changes + 1 })

  // The broadcast pixel reloads the history for the other player: painted just now.
  await expect(other.getByText("à l'instant par Joueur")).toBeVisible()
})

test('palette, grid and help from the keyboard', async ({ page }) => {
  await open(page)
  await page.getByRole('application', { name: 'Toile de pixels' }).focus()
  await page.keyboard.press('g')
  // The settings dialog only exists while open: the setting is read where it is remembered.
  await expect
    .poll(() =>
      page.evaluate(() => (JSON.parse(localStorage.getItem('pixels:settings') ?? '{}') as { grid?: boolean }).grid),
    )
    .toBe(false)

  await page.keyboard.press('c')
  const radios = page.getByRole('radio')
  await expect(radios.locator('xpath=self::*[@aria-checked="true"]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('radiogroup')).toBeHidden()
  await expect(page.getByRole('button', { name: /^Couleurs, couleur actuelle/ })).toBeFocused()

  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Raccourcis clavier' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('the navigation buttons recenter on 0, 0', async ({ page }) => {
  await open(page)
  const coords = page.locator('.coords')
  const box = await page.getByRole('application', { name: 'Toile de pixels' }).boundingBox()
  if (!box) throw new Error('no board')
  // Zoomed in, so the board overflows the view and can be panned.
  await page.getByRole('button', { name: 'Zoomer', exact: true }).click()
  await page.getByRole('button', { name: 'Zoomer', exact: true }).click()
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 300, cy - 200, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Zoomer', exact: true }).hover() // off the board: the view centre shows
  await expect(coords).not.toHaveText(/^X\s*0\s*Y\s*0\s*$/)
  await page.getByRole('button', { name: 'Recentrer sur 0, 0' }).click()
  await expect(coords).toHaveText(/^X\s*0\s*Y\s*0\s*$/)
})

test('a template is moved by hand, laid, and still there after a reload; nothing is painted', async ({ page }) => {
  // 2 × 1 PNG: black, then red.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGNgYGD4/1RV8T8ACkgDKiFv14AAAAAASUVORK5CYII='
  await open(page)
  await page.getByRole('button', { name: 'Modèle', exact: true }).click()
  await page
    .getByLabel('Choisir un modèle')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const live = page.locator('.sr-only[aria-live]')
  await expect(live).toHaveText('Modèle ajouté : place-le sur la toile')
  const before: unknown = await (await page.request.get('/api/boards/main/pixels/0/0')).json()
  // Centred on the view: pixels -1 and 0, 6 px each, the view centre on their top edge.
  const box = await page.getByRole('application', { name: 'Toile de pixels' }).boundingBox()
  const [cx, cy] = [(box?.width ?? 0) / 2, (box?.height ?? 0) / 2]
  await page.mouse.move(cx, cy + 3)
  await page.mouse.down()
  await page.mouse.move(cx + 60, cy + 3, { steps: 4 }) // 10 pixels right
  await page.mouse.up()
  await page.getByRole('button', { name: 'Fermer' }).click() // it is on the board already: closing lays it
  await expect(live).toHaveText('Modèle posé en 9, 0')
  expect(await (await page.request.get('/api/boards/main/pixels/0/0')).json()).toEqual(before)

  await page.reload()
  await open(page)
  await page.getByRole('button', { name: 'Modèle', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue('2')
  await expect(page.getByRole('spinbutton', { name: 'x' })).toHaveValue('9') // where it was laid
  await page.getByRole('button', { name: 'Fermer' }).click() // it is on the board already: closing lays it
  await expect(live).toHaveText('Modèle posé en 9, 0')
})
