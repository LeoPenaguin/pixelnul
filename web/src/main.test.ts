import { afterEach, expect, test, vi } from 'vitest'
import { page } from 'vitest/browser'
import { unmount } from 'svelte'
import { board, config, stubFetch, stubWebSocket } from './test/fakes'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('mounts the app in the body', async () => {
  stubWebSocket()
  stubFetch({
    '/api/config': () => Response.json(config),
    '/api/me': () => Response.json(null),
    '/api/boards/main/': () => new Response(new Uint8Array()),
    '/api/boards/main': () => Response.json(board),
  })
  const { default: app } = await import('./main')
  await expect.element(page.getByRole('application', { name: 'Toile de pixels' })).toBeInTheDocument()
  await unmount(app)
})
