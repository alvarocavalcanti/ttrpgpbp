import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computeResizedDimensions, resizeImageFile } from './imageResize'

describe('computeResizedDimensions', () => {
  it('keeps dimensions when already within the cap', () => {
    expect(computeResizedDimensions(300, 200, 512)).toEqual({ width: 300, height: 200 })
  })

  it('scales down the larger dimension to the cap preserving aspect ratio', () => {
    expect(computeResizedDimensions(1600, 900, 512)).toEqual({ width: 512, height: 288 })
  })

  it('scales down when only one dimension exceeds the cap', () => {
    expect(computeResizedDimensions(200, 1000, 512)).toEqual({ width: 102, height: 512 })
  })

  it('never scales up', () => {
    expect(computeResizedDimensions(10, 10, 512)).toEqual({ width: 10, height: 10 })
  })

  it('handles zero dimensions without dividing by zero', () => {
    expect(computeResizedDimensions(0, 0, 512)).toEqual({ width: 0, height: 0 })
  })
})

describe('resizeImageFile', () => {
  const createBitmap = vi.fn()
  const drawImage = vi.fn()
  const context = { drawImage, imageSmoothingQuality: 'low' }

  beforeEach(() => {
    createBitmap.mockReset()
    drawImage.mockReset()
    context.imageSmoothingQuality = 'low'
    createBitmap.mockResolvedValue({ width: 1600, height: 900, close: vi.fn() })
    vi.stubGlobal('createImageBitmap', createBitmap)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as any)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb: BlobCallback) {
      cb(new Blob(['fake'], { type: 'image/jpeg' }) as Blob)
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('scales down, re-encodes as JPEG, and returns the file with its stored dimensions', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' })
    const resized = await resizeImageFile(file)

    expect(createBitmap).toHaveBeenCalledWith(file)
    expect(drawImage).toHaveBeenCalled()
    expect(resized.file.type).toBe('image/jpeg')
    expect(resized.file.name).toBe('photo.jpg')
    // 1600x900 capped at 512 -> 512x288. The stored size is what reserves the
    // chat box before the image loads.
    expect(resized.width).toBe(512)
    expect(resized.height).toBe(288)
    // High-quality sampling matters most on these steep reductions.
    expect(context.imageSmoothingQuality).toBe('high')
  })

  it('throws when the canvas context is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    await expect(resizeImageFile(new File(['x'], 'x.png'))).rejects.toThrow('Canvas 2D context unavailable')
  })

  it('throws when encoding produces no blob', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb: BlobCallback) {
      cb(null)
    })
    await expect(resizeImageFile(new File(['x'], 'x.png'))).rejects.toThrow('Image encoding failed')
  })
})
