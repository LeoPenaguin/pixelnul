// Test doubles: a fake HTTP server (fetch) and a controllable fake WebSocket.
import { vi } from 'vitest'
import type { Board, Config } from '../lib/api'

export const config: Config = {
  chunkSize: 256,
  worldWidth: 640,
  worldHeight: 360,
  palette: [
    ['#FFFFFF', '#000000'],
    ['#E52521', '#1F5BFF', '#2ECC40'],
  ],
  quota: { burst: 2, refillMs: 1000 },
  auth: [],
}

/** The public board, as anyone sees it without sign-in. */
export const board: Board = {
  id: 'main',
  title: 'pixelnul',
  description: '',
  size: 'L',
  see: 'everyone',
  place: 'signedin',
  created: 0,
  width: 640,
  height: 360,
  access: { see: true, place: true, admin: false, own: false },
}

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>

/** Replaces fetch: `routes` maps a URL prefix (first match wins) to a response; anything else answers 404. */
export function stubFetch(routes: Record<string, Route>) {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    const prefix = Object.keys(routes).find((route) => url.startsWith(route))
    return Promise.resolve(prefix ? routes[prefix](url, init) : new Response('', { status: 404 }))
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

export class FakeWebSocket {
  static readonly OPEN = 1
  static readonly instances: FakeWebSocket[] = []
  static get last() {
    return FakeWebSocket.instances[FakeWebSocket.instances.length - 1]
  }

  readyState = 0
  sent: unknown[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(JSON.parse(data))
  }

  close() {
    this.readyState = 3
    this.onclose?.()
  }

  // Server side:
  open() {
    this.readyState = FakeWebSocket.OPEN
    this.onopen?.()
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

export function stubWebSocket() {
  FakeWebSocket.instances.length = 0
  vi.stubGlobal('WebSocket', FakeWebSocket)
}

/** Waits for the browser to render a few frames. */
export const frames = async (count = 3) => {
  for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame)
}
