import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { FakeWebSocket, stubWebSocket } from '../test/fakes'
import { Live, wsUrl } from './live'

const handlers = () => ({ onOpen: vi.fn(), onClose: vi.fn(), onPixel: vi.fn(), onRefused: vi.fn() })

beforeEach(stubWebSocket)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('connects to /ws on the same host and relays messages', () => {
  const spies = handlers()
  const live = new Live(spies)
  live.connect()
  const ws = FakeWebSocket.last
  expect(ws.url).toBe(`ws://${location.host}/ws`)
  expect(live.send(1, 2, 3)).toBe(false) // not open yet

  ws.open()
  expect(spies.onOpen).toHaveBeenCalled()
  expect(live.open).toBe(true)
  expect(live.send(1, 2, 3)).toBe(true)
  expect(ws.sent).toEqual([{ x: 1, y: 2, c: 3 }])

  ws.receive({ t: 'b', p: [1, 2, 3, -4, 5, 6] })
  expect(spies.onPixel.mock.calls).toEqual([
    [1, 2, 3],
    [-4, 5, 6],
  ])
})

test('a pixel not broadcast back within 3 s is refused; its echo, or a paint over it, settles it', () => {
  vi.useFakeTimers()
  const spies = handlers()
  const live = new Live(spies)
  live.connect()
  const ws = FakeWebSocket.last
  ws.open()
  live.send(1, 2, 3)
  live.send(4, 5, 6)
  live.send(7, 8, 9)
  vi.advanceTimersByTime(2000)
  live.send(7, 8, 1) // sent again: waits from now
  ws.receive({ t: 'b', p: [1, 2, 3, 4, 5, 0] }) // (4, 5): someone else's colour came after ours
  vi.advanceTimersByTime(2999)
  expect(spies.onRefused).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(spies.onRefused.mock.calls).toEqual([[7, 8]])

  live.send(1, 1, 1)
  live.close() // nothing left to take back
  vi.advanceTimersByTime(5000)
  expect(spies.onRefused).toHaveBeenCalledTimes(1)
})

test('reconnects after a drop, not after close()', () => {
  vi.useFakeTimers()
  const spies = handlers()
  const live = new Live(spies)
  live.connect()
  FakeWebSocket.last.close()
  expect(spies.onClose).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(999)
  expect(FakeWebSocket.instances).toHaveLength(1) // at least 1 s
  vi.advanceTimersByTime(1001)
  expect(FakeWebSocket.instances).toHaveLength(2) // at most 2 s

  live.close()
  vi.advanceTimersByTime(5000)
  expect(FakeWebSocket.instances).toHaveLength(2)
  expect(spies.onClose).toHaveBeenCalledTimes(1)
})

test('close() or reconnect() during the wait after a drop cancels the pending attempt', () => {
  vi.useFakeTimers()
  const live = new Live(handlers())
  live.connect()
  FakeWebSocket.last.close()
  live.reconnect() // e.g. a pseudo chosen meanwhile
  vi.advanceTimersByTime(5000)
  expect(FakeWebSocket.instances).toHaveLength(2) // one new connection, not two

  FakeWebSocket.last.close()
  live.close() // e.g. the board turned private
  vi.advanceTimersByTime(5000)
  expect(FakeWebSocket.instances).toHaveLength(2)
})

test('reconnect() opens a new connection without signalling a drop', () => {
  const spies = handlers()
  const live = new Live(spies)
  live.connect()
  const first = FakeWebSocket.last
  live.reconnect()
  expect(first.readyState).toBe(3)
  expect(FakeWebSocket.instances).toHaveLength(2)
  expect(spies.onClose).not.toHaveBeenCalled()
  new Live(spies).reconnect() // never connected: just connects
  expect(FakeWebSocket.instances).toHaveLength(3)
})

test('uses wss over https', () => {
  expect(wsUrl({ protocol: 'https:', host: 'pixels.example' })).toBe('wss://pixels.example/ws')
  expect(wsUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173/ws')
})

test('close() without a connection does not throw', () => {
  expect(() => {
    new Live(handlers()).close()
  }).not.toThrow()
})
