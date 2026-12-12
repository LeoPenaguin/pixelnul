import { afterEach, expect, test, vi } from 'vitest'
import { config, stubFetch } from '../../test/fakes'
import { hexToRgb, packColors } from '../colors'
import { Chunks, decodeChunk } from './chunks'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const pixelAt = (c: OffscreenCanvas, x: number, y: number) =>
  Array.from(c.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3))

test('hexToRgb', () => {
  expect(hexToRgb('#E52521')).toEqual([0xe5, 0x25, 0x21])
})

test('decodeChunk: byte = colour index, missing or unknown = white', () => {
  const image = decodeChunk(new Uint8Array([1, 9]), packColors(['#FFFFFF', '#000000']), 2)
  expect(Array.from(image.data)).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255])
})

test('loads a chunk once, applies pixels received while loading', async () => {
  let release: (r: Response) => void = () => undefined
  const fetch = stubFetch({ '/api/boards/main/chunks/': () => new Promise<Response>((resolve) => (release = resolve)) })
  const changed = vi.fn()
  const chunks = new Chunks(config, changed)

  expect(chunks.get(-1, 0)).toBeUndefined()
  expect(chunks.get(-1, 0)).toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith('/api/boards/main/chunks/-1/0', undefined)

  chunks.setPixel(-256, 1, 2) // chunk loading: set aside
  chunks.setPixel(5000, 5000, 1) // chunk never requested: ignored
  release(new Response(new Uint8Array([1])))
  await vi.waitFor(() => {
    expect(chunks.get(-1, 0)).toBeInstanceOf(OffscreenCanvas)
  })
  const c = chunks.get(-1, 0)!
  expect(pixelAt(c, 0, 0)).toEqual([0, 0, 0])
  expect(pixelAt(c, 0, 1)).toEqual([0xe5, 0x25, 0x21])
  expect(changed).toHaveBeenCalled()

  chunks.setPixel(-255, 0, 3) // chunk ready: drawn right away
  expect(pixelAt(c, 1, 0)).toEqual([0x1f, 0x5b, 0xff])
})

test('a failed load is forgotten then requested again', async () => {
  vi.useFakeTimers()
  const fetch = stubFetch({ '/api/boards/main/chunks/': () => new Response('', { status: 500 }) })
  const changed = vi.fn()
  const chunks = new Chunks(config, changed)
  chunks.get(0, 0)
  await vi.waitFor(() => {
    expect(chunks.size).toBe(0)
  })
  vi.advanceTimersByTime(2000)
  expect(changed).toHaveBeenCalled()
  chunks.get(0, 0)
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('a reload keeps showing the chunk until its new image, then replays the pixels received meanwhile', async () => {
  const releases: ((r: Response) => void)[] = []
  stubFetch({ '/api/boards/main/chunks/': () => new Promise<Response>((resolve) => releases.push(resolve)) })
  const chunks = new Chunks(config, vi.fn())
  chunks.get(0, 0)
  releases[0](new Response(new Uint8Array([1])))
  await vi.waitFor(() => {
    expect(chunks.get(0, 0)).toBeInstanceOf(OffscreenCanvas)
  })
  const old = chunks.get(0, 0)!

  chunks.reload()
  expect(chunks.get(0, 0)).toBe(old) // still shown while reloading
  chunks.setPixel(1, 0, 2)
  expect(pixelAt(old, 1, 0)).toEqual([0xe5, 0x25, 0x21]) // drawn right away
  releases[1](new Response(new Uint8Array([0, 0, 3])))
  await vi.waitFor(() => {
    expect(chunks.get(0, 0)).not.toBe(old)
  })
  const fresh = chunks.get(0, 0)!
  expect(pixelAt(fresh, 0, 0)).toEqual([0xff, 0xff, 0xff]) // the new image
  expect(pixelAt(fresh, 1, 0)).toEqual([0xe5, 0x25, 0x21]) // the pixel received meanwhile, replayed
  expect(pixelAt(fresh, 2, 0)).toEqual([0x1f, 0x5b, 0xff])
})

test('reload(at) loads again the chunk holding a pixel, only if shown', () => {
  const fetch = stubFetch({ '/api/boards/main/chunks/': () => new Response(new Uint8Array()) })
  const chunks = new Chunks(config, vi.fn())
  chunks.reload({ x: 300, y: 0 }) // never requested: nothing to take back
  expect(fetch).not.toHaveBeenCalled()
  chunks.get(1, 0)
  chunks.reload({ x: 300, y: 0 })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][0]).toContain('/chunks/1/0')
})

test('a response superseded by a newer load is ignored', async () => {
  const releases: ((r: Response) => void)[] = []
  stubFetch({ '/api/boards/main/chunks/': () => new Promise<Response>((resolve) => releases.push(resolve)) })
  const chunks = new Chunks(config, vi.fn())
  chunks.get(0, 0)
  chunks.reload()
  releases[0](new Response(new Uint8Array([1])))
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(chunks.get(0, 0)).toBeUndefined() // waits for the newer one
  releases[1](new Response(new Uint8Array([3])))
  await vi.waitFor(() => {
    expect(pixelAt(chunks.get(0, 0)!, 0, 0)).toEqual([0x1f, 0x5b, 0xff])
  })
})

test('a failure superseded by a newer load does not touch it', async () => {
  const fails: ((e: Error) => void)[] = []
  stubFetch({ '/api/boards/main/chunks/': () => new Promise<Response>((_, reject) => fails.push(reject)) })
  const chunks = new Chunks(config, vi.fn())
  chunks.get(0, 0)
  chunks.reload() // newer load in progress
  fails[0](new Error('coupure'))
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(chunks.size).toBe(1)
})

test('a failed reload keeps the image and tries again', async () => {
  let answer = () => new Response(new Uint8Array([1]))
  const fetch = stubFetch({ '/api/boards/main/chunks/': () => answer() })
  const chunks = new Chunks(config, vi.fn())
  chunks.get(0, 0)
  await vi.waitFor(() => {
    expect(chunks.get(0, 0)).toBeInstanceOf(OffscreenCanvas)
  })
  const old = chunks.get(0, 0)
  vi.useFakeTimers()
  answer = () => new Response('', { status: 500 })
  chunks.reload()
  await vi.waitFor(() => {
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(chunks.get(0, 0)).toBe(old)
  answer = () => new Response(new Uint8Array([3]))
  await vi.advanceTimersByTimeAsync(2000)
  expect(fetch).toHaveBeenCalledTimes(3)
  vi.useRealTimers()
  await vi.waitFor(() => {
    expect(chunks.get(0, 0)).not.toBe(old)
  })
})
