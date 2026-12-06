import { describe, expect, it } from 'vitest'
import { readImage } from './picture'

describe('readImage', () => {
  it('decodes an image file into its pixels', async () => {
    const canvas = new OffscreenCanvas(2, 1)
    const ctx = canvas.getContext('2d')
    ctx!.fillStyle = '#E52521'
    ctx!.fillRect(1, 0, 1, 1)
    const image = await readImage(await canvas.convertToBlob())
    expect([image.width, image.height]).toEqual([2, 1])
    expect([...image.data]).toEqual([0, 0, 0, 0, 229, 37, 33, 255])
  })

  it('rejects a file that is not an image', async () => {
    await expect(readImage(new Blob(['nope']))).rejects.toThrow()
  })
})
