import { describe, expect, test, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { config } from '../../test/fakes'
import '../../app.css' // the dialog overlay needs its size to be clicked
import Palette from './Palette.svelte'
import Quota from './Quota.svelte'
import TemplateBar from './TemplateBar.svelte'
import Toolbar from './Toolbar.svelte'

describe('Palette', () => {
  test('a rule sets the first and the last rows apart', async () => {
    const one = ['#FFFFFF']
    await render(Palette, { rows: [one, one, one, one], color: 0, onpick: vi.fn(), onclose: vi.fn() })
    expect(document.querySelectorAll('.rule')).toHaveLength(2)
  })

  test('named radio buttons, arrow navigation', async () => {
    const screen = await render(Palette, { rows: config.palette, color: 1, onpick: vi.fn(), onclose: vi.fn() })
    const black = screen.getByRole('radio', { name: 'Noir' })
    await expect.element(black).toBeChecked()
    await expect.element(black).toHaveAttribute('tabindex', '0')
    screen.component.focus()
    await expect.element(black).toHaveFocus()

    await userEvent.keyboard('{ArrowDown}')
    await expect.element(screen.getByRole('radio', { name: 'Bleu' })).toHaveFocus()
    await expect.element(screen.getByRole('radio', { name: 'Bleu' })).toBeChecked()
    await userEvent.keyboard('x') // other key: nothing
    await expect.element(screen.getByRole('radio', { name: 'Bleu' })).toBeChecked()

    await screen.getByRole('radio', { name: 'Blanc' }).click()
    await expect.element(screen.getByRole('radio', { name: 'Blanc' })).toBeChecked()
  })

  test('writes the selected colour name, or the hovered one', async () => {
    const screen = await render(Palette, { rows: config.palette, color: 1, onpick: vi.fn(), onclose: vi.fn() })
    const caption = screen.container.querySelector<HTMLElement>('.caption')
    await expect.element(caption).toHaveTextContent('Noir')
    await userEvent.hover(screen.getByRole('radio', { name: 'Bleu' }))
    await expect.element(caption).toHaveTextContent('Bleu')
    await userEvent.unhover(screen.getByRole('radio', { name: 'Bleu' }))
    await expect.element(caption).toHaveTextContent('Noir')
  })
})

describe('Quota', () => {
  test('available pixels and refill, read by screen readers', async () => {
    const rules = { burst: 3, refillMs: 1000 }
    const screen = await render(Quota, { rules, snapshot: { n: 3, at: 0 }, now: 0 })
    await expect.element(screen.getByText('3 pixels disponibles sur 3')).toBeInTheDocument()
    await screen.rerender({ snapshot: { n: 0.5, at: 0 } })
    await expect.element(screen.getByText('0 pixel disponible sur 3, prochain dans 1 secondes')).toBeInTheDocument()
  })

  test('fills one block per available pixel and the next one by its refill', async () => {
    const screen = await render(Quota, { rules: { burst: 3, refillMs: 1000 }, snapshot: { n: 1.5, at: 0 }, now: 0 })
    const fills = [...screen.container.querySelectorAll<HTMLElement>('.fill')].map((fill) => fill.style.height)
    expect(fills).toEqual(['100%', '50%', '0%'])
    await expect.element(screen.getByText('1', { exact: true })).toBeVisible()
  })

  test('shows empty blocks and no count until the server tells it', async () => {
    const screen = await render(Quota, { rules: { burst: 3, refillMs: 1000 }, snapshot: null, now: 0 })
    const fills = [...screen.container.querySelectorAll<HTMLElement>('.fill')].map((fill) => fill.style.height)
    expect(fills).toEqual(['0%', '0%', '0%'])
    expect(screen.container.querySelector('.num')?.textContent).toBe('')
    expect(screen.container.querySelector('.quota')?.classList.contains('empty')).toBe(false) // not « 0 », unknown
  })

  test('animates a refill, not a painted pixel', async () => {
    const screen = await render(Quota, { rules: { burst: 3, refillMs: 1000 }, snapshot: { n: 1.5, at: 0 }, now: 0 })
    const fill = () => screen.container.querySelectorAll('.fill')[1]
    expect(fill()).not.toHaveClass('rising')
    await screen.rerender({ now: 250 }) // refilling
    expect(fill()).toHaveClass('rising')
    await screen.rerender({ snapshot: { n: 0.75, at: 250 } }) // a pixel painted
    expect(fill()).not.toHaveClass('rising')
  })
})

describe('Toolbar', () => {
  const props = {
    rows: config.palette,
    color: 1,
    open: false,
    quota: { burst: 2, refillMs: 1000 },
    snapshot: { n: 2, at: 0 },
    now: 0,
    template: false,
    ontemplate: vi.fn(),
  }

  test('opens the palette with focus inside, closes it handing focus back', async () => {
    const screen = await render(Toolbar, props)
    const button = screen.getByRole('button', { name: /^Couleurs/ })
    await expect.element(button).toHaveAccessibleName('Couleurs, couleur actuelle : Noir')
    await expect.element(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect.element(screen.getByRole('radio', { name: 'Noir' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(button).toHaveAccessibleName('Couleurs, couleur actuelle : Rouge')

    screen.component.close() // focus in the palette: handed back to the button
    await expect.element(button).toHaveFocus()
    await expect.element(screen.getByRole('radiogroup')).not.toBeInTheDocument()

    await screen.component.toggle()
    await screen.component.toggle() // second call: closes
    await expect.element(screen.getByRole('radiogroup')).not.toBeInTheDocument()

    await screen.component.toggle()
    ;(document.activeElement as HTMLElement).blur()
    screen.component.close() // focus elsewhere: left alone
    await expect.element(button).not.toHaveFocus()

    await expect.element(screen.getByText('2 pixels disponibles sur 2')).toBeInTheDocument()
  })

  test('a click on a colour picks it and closes the palette, focus back on the button', async () => {
    const screen = await render(Toolbar, props)
    const button = screen.getByRole('button', { name: /^Couleurs/ })
    await button.click()
    await screen.getByRole('radio', { name: 'Blanc' }).click()
    await expect.element(screen.getByRole('radiogroup')).not.toBeInTheDocument()
    await expect.element(button).toHaveAccessibleName('Couleurs, couleur actuelle : Blanc')
    await expect.element(button).toHaveFocus()
  })

  test('the close cross closes the palette, focus back on the button', async () => {
    const screen = await render(Toolbar, props)
    const button = screen.getByRole('button', { name: /^Couleurs/ })
    await button.click()
    await screen.getByRole('button', { name: 'Fermer' }).click()
    await expect.element(screen.getByRole('radiogroup')).not.toBeInTheDocument()
    await expect.element(button).toHaveFocus()
  })

  test('writes the colour name next to the swatch', async () => {
    const screen = await render(Toolbar, props)
    await expect.element(screen.getByRole('button', { name: /^Couleurs/ })).toHaveTextContent('Noir')
  })

  test('the template button toggles its bar, pressed while open', async () => {
    const ontemplate = vi.fn()
    const screen = await render(Toolbar, { ...props, template: true, ontemplate })
    await expect.element(screen.getByRole('button', { name: 'Modèle' })).toHaveAttribute('aria-pressed', 'true')
    const button = screen.getByRole('button', { name: 'Modèle' })
    button.element().focus() // a focused button shows its tooltip, read as its description
    await expect
      .element(button)
      .toHaveAccessibleDescription('Modèle : une image à reproduire, visible pour toi seulement')
    await screen.getByRole('button', { name: 'Modèle' }).click()
    expect(ontemplate).toHaveBeenCalledOnce()
    await expect.element(screen.getByRole('button', { name: 'Masquer le modèle' })).not.toBeInTheDocument()
  })

  test('the eye hides or shows the template, pressed while hidden', async () => {
    const onhide = vi.fn()
    const screen = await render(Toolbar, { ...props, onhide })
    const eye = screen.getByRole('button', { name: 'Masquer le modèle' })
    await expect.element(eye).toHaveAttribute('aria-pressed', 'false')
    eye.element().focus()
    await expect.element(eye).toHaveAccessibleDescription('Masquer le modèle (M)')
    await eye.click()
    expect(onhide).toHaveBeenCalledOnce()
    await screen.rerender({ hidden: true })
    await expect.element(eye).toHaveAttribute('aria-pressed', 'true')
    ;(document.activeElement as HTMLElement).blur() // the click closed the tooltip: focus again to reopen it
    eye.element().focus()
    await expect.element(eye).toHaveAccessibleDescription('Afficher le modèle (M)')
    await screen.rerender({ template: true })
    await expect.element(eye).toBeDisabled() // the bar is open: editing shows it
  })

  test('without a limit, no gauge', async () => {
    const screen = await render(Toolbar, { ...props, quota: null })
    await expect.element(screen.getByRole('button', { name: /^Couleurs/ })).toBeVisible()
    await expect.element(screen.getByText(/disponible/)).not.toBeInTheDocument()
  })
})

describe('TemplateBar', () => {
  const picture = { data: new Uint8ClampedArray(4 * 6 * 4), width: 4, height: 6 }
  const callbacks = () => ({
    onimport: vi.fn(() => Promise.resolve<string | null>('Image illisible')),
    onresize: vi.fn(),
    onmove: vi.fn(),
    onshare: vi.fn(),
    onremove: vi.fn(),
    onclose: vi.fn(),
  })

  test('without a template, picks one; a refusal says why', async () => {
    const cb = callbacks()
    const screen = await render(TemplateBar, { template: null, ...cb })
    expect(document.querySelector('.mode-frame')).toBeNull() // clicks still paint
    await expect.element(screen.getByRole('heading', { name: 'Modèle' })).toBeVisible()
    await expect.element(screen.getByText('Quel modèle reproduire ?')).toBeVisible()
    await expect.element(screen.getByText('Visible pour toi seulement.')).toBeVisible()
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    await screen.getByText('Choisir un modèle', { exact: true }).click() // the button opens the hidden field
    expect(click).toHaveBeenCalledOnce()
    click.mockRestore()
    const file = new File(['x'], 'cat.png', { type: 'image/png' })
    await userEvent.upload(screen.getByLabelText('Choisir un modèle'), file)
    expect(cb.onimport).toHaveBeenCalledWith(file)
    await expect.element(screen.getByText('Image illisible')).toBeVisible()
    await expect.element(screen.getByText('cat.png')).toBeVisible()
    cb.onimport.mockResolvedValueOnce(null)
    await userEvent.upload(screen.getByLabelText('Choisir un modèle'), file)
    await expect.element(screen.getByText('Image illisible')).not.toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText('Choisir un modèle'), []) // no file: nothing
    expect(cb.onimport).toHaveBeenCalledTimes(2)
    await screen.getByRole('button', { name: 'Fermer' }).click()
    expect(cb.onclose).toHaveBeenCalledOnce()
  })

  test('with one: resized by round scales, closed by the cross, deleted back to picking one', async () => {
    const cb = callbacks()
    const template = { picture, source: picture, x: 1, y: 2, placing: true, hidden: false }
    const screen = await render(TemplateBar, { template, ...cb })
    expect(document.querySelector('.mode-frame')).not.toBeNull() // a click does something else: the screen says so
    await expect.element(screen.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(4)
    await expect.element(screen.getByText('× 6')).toBeVisible()
    await screen.getByRole('button', { name: 'Réduire' }).click()
    await screen.getByRole('button', { name: 'Agrandir' }).click()
    expect(cb.onresize.mock.calls).toEqual([[2], [8]]) // ½ and ×2 of the image, 4 wide
    await screen.getByRole('button', { name: 'Fermer' }).click()
    expect(cb.onclose).toHaveBeenCalledOnce()
    const thin = { data: new Uint8ClampedArray(4 * 6), width: 1, height: 6 }
    await screen.rerender({ template: { ...template, picture: thin } })
    await screen.getByRole('button', { name: 'Réduire' }).click()
    expect(cb.onresize).toHaveBeenLastCalledWith(1) // never under a pixel
    await screen.getByRole('button', { name: 'Supprimer' }).click()
    expect(cb.onremove).toHaveBeenCalledOnce()
    await screen.rerender({ template: null })
    await expect.element(screen.getByText('Choisir un modèle', { exact: true })).toHaveFocus() // not lost
  })

  test('shows its position and width, and takes typed ones to lay a shared template exactly', async () => {
    const cb = callbacks()
    const template = { picture, source: picture, x: -12, y: 7, placing: true, hidden: false }
    const screen = await render(TemplateBar, { template, ...cb })
    const x = screen.getByRole('spinbutton', { name: 'x' })
    const y = screen.getByRole('spinbutton', { name: 'y' })
    const width = screen.getByRole('spinbutton', { name: 'Largeur' })
    await expect.element(x).toHaveValue(-12)
    await expect.element(y).toHaveValue(7)
    // As wide as what they hold, while typing too.
    await expect.poll(() => (x.element() as HTMLInputElement).style.width).toBe('calc(3ch + 16px)')
    await expect.poll(() => (width.element() as HTMLInputElement).style.width).toBe('calc(1ch + 4px)')
    await userEvent.fill(x, '-3200')
    await expect.poll(() => (x.element() as HTMLInputElement).style.width).toBe('calc(5ch + 16px)')
    await userEvent.fill(x, '30')
    await userEvent.keyboard('{Enter}')
    await userEvent.fill(y, '-4.4') // whole pixels only
    await userEvent.keyboard('{Enter}')
    expect(cb.onmove.mock.calls).toEqual([
      [30, 7],
      [-12, -4],
    ])
    await userEvent.fill(width, '64')
    await userEvent.keyboard('{Enter}')
    await userEvent.fill(width, '-3')
    await userEvent.keyboard('{Enter}')
    expect(cb.onresize.mock.calls).toEqual([[64], [1]]) // never under a pixel
    // Emptied, or the same value: nothing changes and the field shows the template again.
    await userEvent.fill(x, '')
    await userEvent.keyboard('{Enter}')
    await expect.element(x).toHaveValue(-12)
    await expect.poll(() => (x.element() as HTMLInputElement).style.width).toBe('calc(3ch + 16px)') // refitted
    await userEvent.fill(width, '4')
    await userEvent.keyboard('{Enter}')
    expect(cb.onmove).toHaveBeenCalledTimes(2)
    expect(cb.onresize).toHaveBeenCalledTimes(2)
    // Moved on the board: the fields follow.
    await screen.rerender({ template: { ...template, x: 100, y: -50 } })
    await expect.element(x).toHaveValue(100)
    await expect.element(y).toHaveValue(-50)
  })

  test('its fields follow it while it is dragged on the board', async () => {
    const template = { picture, source: picture, x: 1, y: 2, placing: true, hidden: false }
    const screen = await render(TemplateBar, { template, ...callbacks() })
    await screen.rerender({ dragged: { x: 30, y: -5, w: 8, h: 11.6 } })
    await expect.element(screen.getByRole('spinbutton', { name: 'x' })).toHaveValue(30)
    await expect.element(screen.getByRole('spinbutton', { name: 'y' })).toHaveValue(-5)
    await expect.element(screen.getByRole('spinbutton', { name: 'Largeur' })).toHaveValue(8)
    await expect.element(screen.getByText('× 12')).toBeVisible()
    await expect.element(screen.getByRole('spinbutton', { name: /^Échelle/ })).toHaveValue(2) // 8 for an image 4 wide
  })

  test('its scale against the original image: shown, and typed to resize it', async () => {
    const cb = callbacks()
    const source = { ...picture, width: 3 } // only its width counts
    const template = { picture, source, x: 1, y: 2, placing: true, hidden: false }
    const screen = await render(TemplateBar, { template, ...cb })
    const scale = screen.getByRole('spinbutton', { name: /^Échelle/ })
    await expect.element(scale).toHaveValue(1.33) // 4 pixels for an image 3 wide
    await userEvent.fill(scale, '2')
    await userEvent.keyboard('{Enter}')
    await userEvent.fill(scale, '0.001')
    await userEvent.keyboard('{Enter}')
    expect(cb.onresize.mock.calls).toEqual([[6], [1]]) // never under a pixel
  })

  test('shows a picture of it, and shares it', async () => {
    const cb = callbacks()
    const template = { picture, source: picture, x: 1, y: 2, placing: true, hidden: false }
    const screen = await render(TemplateBar, { template, ...cb })
    expect(screen.container.querySelector('img')?.src).toMatch(/^data:image\/png/)
    await screen.getByRole('button', { name: 'Partager' }).click()
    expect(cb.onshare).toHaveBeenCalledOnce()
  })
})
