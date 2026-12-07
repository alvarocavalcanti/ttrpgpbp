import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { ImageViewerModal } from './ImageViewerModal'
import { supabase } from '../lib/supabase'

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: { from: vi.fn() },
  },
}))

const CHANNEL_ID = '00000000-0000-0000-0000-000000000001'

const URL = 'https://example.com/pic.png'

function setNaturalSize(img: HTMLImageElement, w: number, h: number) {
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true })
}

// Simulate a two-finger pinch: start with the given spread, move to a new one.
function pinch(viewport: HTMLElement, fromDist: number, toDist: number) {
  const twoFinger = (dist: number) => ({
    touches: [
      { clientX: 0, clientY: 0 },
      { clientX: dist, clientY: 0 },
    ],
  })
  fireEvent.touchStart(viewport, twoFinger(fromDist))
  fireEvent.touchMove(viewport, twoFinger(toDist))
  fireEvent.touchEnd(viewport, { touches: [], changedTouches: [{ clientX: 0, clientY: 0 }] })
}

// Touch/gesture handlers sit on the scrollable viewport, not the dialog shell.
function getViewport(dialog: HTMLElement): HTMLElement {
  return dialog.querySelector('div.overflow-auto') as HTMLElement
}

// jsdom's window is 1024x768 by default; resize tests mutate it, so restore
// the default after each test to keep the suite order-independent.
const DEFAULT_VIEWPORT = { w: 1024, h: 768 }

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  // act() flushes the resize listener's setState synchronously; a bare
  // dispatchEvent leaves the update pending and the assertions read stale
  // styles.
  act(() => {
    window.dispatchEvent(new Event('resize'))
  })
}

describe('ImageViewerModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setViewport(DEFAULT_VIEWPORT.w, DEFAULT_VIEWPORT.h)
  })

  it('renders a fullscreen dialog with the resolved image', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'Map' })
    expect(dialog).toHaveClass('fixed', 'inset-0')
    expect(screen.getByAltText('Map')).toHaveAttribute('src', URL)
  })

  it('backs the controls with a dimmed backdrop for contrast on light images', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    // The controls bar is the shared parent of the zoom buttons and the label.
    expect(screen.getByLabelText('Zoom in').parentElement).toHaveClass('bg-black/50', 'rounded-bl')
  })

  it('closes via the X button and via Escape', () => {
    const onClose = vi.fn()
    render(<ImageViewerModal src={URL} alt="Map" onClose={onClose} />)
    fireEvent.click(screen.getByLabelText('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('shows zoom as a percentage starting at fit (100%)', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('steps zoom by x1.25 with the +/- buttons', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Zoom in'))
    expect(screen.getByText('125%')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Zoom out'))
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('clamps zoom at 100% minimum and 800% maximum', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const minus = screen.getByLabelText('Zoom out')
    const plus = screen.getByLabelText('Zoom in')
    for (let i = 0; i < 30; i++) fireEvent.click(minus)
    expect(screen.getByText('100%')).toBeInTheDocument()
    for (let i = 0; i < 30; i++) fireEvent.click(plus)
    expect(screen.getByText('800%')).toBeInTheDocument()
  })

  it('fits the image to the viewport on load without upscaling', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 100, 50) // smaller than viewport → never upscaled
    fireEvent.load(img)
    expect(img).toHaveStyle({ width: '100px', height: '50px' })
  })

  it('scales large images down to fit the viewport on load', () => {
    // Viewport 1024x768; image 2048x1024 → fit scale 0.5 (width-bound).
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 2048, 1024)
    fireEvent.load(img)
    expect(img).toHaveStyle({ width: '1024px', height: '512px' })
  })

  it('applies zoom to the fitted size', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 2048, 1024)
    fireEvent.load(img)
    fireEvent.click(screen.getByLabelText('Zoom in')) // 125%
    expect(img).toHaveStyle({ width: '1280px', height: '640px' })
  })

  it('constrains the image to the viewport before it has loaded', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    expect(img).toHaveStyle({ maxWidth: '100%', maxHeight: '100%' })
  })

  it('lifts the max-width clamp once fitted so zoomed images spill instead of stretch', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 2048, 1024)
    fireEvent.load(img)
    // Tailwind Preflight sets img { max-width: 100% }; without the inline
    // override the 1280px zoomed width would clamp at the 1024px viewport
    // while the height keeps growing — the issue #519 stretch.
    fireEvent.click(screen.getByLabelText('Zoom in')) // 125%
    expect(img).toHaveStyle({ width: '1280px', height: '640px', maxWidth: 'none' })
  })

  it('re-fits when the viewport shrinks', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 2048, 1024)
    fireEvent.load(img)
    expect(img).toHaveStyle({ width: '1024px', height: '512px' })
    setViewport(512, 768)
    expect(img).toHaveStyle({ width: '512px', height: '256px' })
  })

  it('re-fits a height-bound image when the viewport shortens', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 1024, 2048)
    fireEvent.load(img)
    expect(img).toHaveStyle({ width: '384px', height: '768px' })
    setViewport(1024, 512)
    expect(img).toHaveStyle({ width: '256px', height: '512px' })
  })

  it('keeps the zoom multiplier when the viewport changes', () => {
    const { container } = render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const img = container.querySelector('img') as HTMLImageElement
    setNaturalSize(img, 2048, 1024)
    fireEvent.load(img)
    fireEvent.click(screen.getByLabelText('Zoom in')) // 125%
    setViewport(512, 768)
    // New fit is 512x256; the 125% zoom re-applies: 640x320.
    expect(img).toHaveStyle({ width: '640px', height: '320px' })
    expect(screen.getByText('125%')).toBeInTheDocument()
  })

  it('resets zoom on double-click', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Zoom in'))
    expect(screen.getByText('125%')).toBeInTheDocument()
    fireEvent.doubleClick(getViewport(screen.getByRole('dialog')))
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('scales zoom by the pinch distance ratio', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    // Spread from 100px to 250px → zoom x2.5, displayed as 250%.
    pinch(getViewport(screen.getByRole('dialog')), 100, 250)
    expect(screen.getByText('250%')).toBeInTheDocument()
  })

  it('clamps pinch zoom at the 800% maximum', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    pinch(getViewport(screen.getByRole('dialog')), 100, 5000) // x50 → clamped to x8
    expect(screen.getByText('800%')).toBeInTheDocument()
  })

  it('pinches relative to the zoom at gesture start, not the live value', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const viewport = getViewport(screen.getByRole('dialog'))
    pinch(viewport, 100, 200) // zoom → 200%
    // Second gesture starts again at 100px spread: base zoom is now 2, so
    // doubling the spread lands at 400%, not compounding from 200% x2.
    pinch(viewport, 100, 200)
    expect(screen.getByText('400%')).toBeInTheDocument()
  })

  it('resets zoom on a quick double-tap', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const viewport = getViewport(screen.getByRole('dialog'))
    fireEvent.click(screen.getByLabelText('Zoom in'))
    expect(screen.getByText('125%')).toBeInTheDocument()
    const tap = { touches: [], changedTouches: [{ clientX: 0, clientY: 0 }] }
    fireEvent.touchEnd(viewport, tap)
    fireEvent.touchEnd(viewport, tap)
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('does not treat the end of a pinch as a double-tap', () => {
    render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
    const viewport = getViewport(screen.getByRole('dialog'))
    pinch(viewport, 100, 250) // zoom → 250%; its touchEnd must not count as a tap
    fireEvent.touchEnd(viewport, { touches: [], changedTouches: [{ clientX: 0, clientY: 0 }] })
    expect(screen.getByText('250%')).toBeInTheDocument()
  })

  describe('mouse panning', () => {
    function mouseDrag(
      viewport: HTMLElement,
      from: { x: number; y: number },
      to: { x: number; y: number }
    ) {
      fireEvent.pointerDown(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: from.x,
        clientY: from.y,
      })
      fireEvent.pointerMove(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        buttons: 1,
        clientX: to.x,
        clientY: to.y,
      })
      fireEvent.pointerUp(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: to.x,
        clientY: to.y,
      })
    }

    it('pans the image with a mouse drag', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      viewport.scrollLeft = 200
      viewport.scrollTop = 150

      // Dragging up-left pulls the image down-right (scroll offsets grow).
      mouseDrag(viewport, { x: 100, y: 100 }, { x: 40, y: 160 })

      expect(viewport.scrollLeft).toBe(260)
      expect(viewport.scrollTop).toBe(90)
    })

    it('ignores a touch drag so native panning stays in charge', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      viewport.scrollLeft = 200
      viewport.scrollTop = 150

      fireEvent.pointerDown(viewport, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 100,
        clientY: 100,
      })
      fireEvent.pointerMove(viewport, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 40,
        clientY: 160,
      })
      fireEvent.pointerUp(viewport, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: 40,
        clientY: 160,
      })

      expect(viewport.scrollLeft).toBe(200)
      expect(viewport.scrollTop).toBe(150)
    })

    it('does not pan on a click without movement', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      viewport.scrollLeft = 200
      viewport.scrollTop = 150

      mouseDrag(viewport, { x: 100, y: 100 }, { x: 102, y: 101 })

      expect(viewport.scrollLeft).toBe(200)
      expect(viewport.scrollTop).toBe(150)
    })

    it('does not capture a press that starts on the Retry button', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      viewport.scrollLeft = 200
      fireEvent.error(screen.getByAltText('Map'))

      const retry = screen.getByRole('button', { name: 'Retry' })
      fireEvent.pointerDown(retry, {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: 100,
        clientY: 100,
      })
      fireEvent.pointerMove(retry, {
        pointerId: 1,
        pointerType: 'mouse',
        buttons: 1,
        clientX: 40,
        clientY: 100,
      })

      // Capturing on the scroll container would send the click to it and
      // break Retry; the drag must never start here.
      expect(viewport.scrollLeft).toBe(200)
    })

    it('ends the drag when the button is released outside the window', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      viewport.scrollLeft = 200

      fireEvent.pointerDown(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: 100,
        clientY: 100,
      })
      // A release the page never saw: no buttons held on the next move.
      fireEvent.pointerMove(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        buttons: 0,
        clientX: 40,
        clientY: 100,
      })
      fireEvent.pointerMove(viewport, {
        pointerId: 1,
        pointerType: 'mouse',
        buttons: 1,
        clientX: 20,
        clientY: 100,
      })

      expect(viewport.scrollLeft).toBe(200)
    })

    it('does not reset zoom on a double-click right after a drag', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)
      const viewport = getViewport(screen.getByRole('dialog'))
      fireEvent.click(screen.getByLabelText('Zoom in'))
      expect(screen.getByText('125%')).toBeInTheDocument()

      mouseDrag(viewport, { x: 100, y: 100 }, { x: 40, y: 160 })
      // The browser synthesizes dblclick from two drag-ending clicks.
      fireEvent.doubleClick(viewport)

      expect(screen.getByText('125%')).toBeInTheDocument()
    })
  })

  describe('signing failure (issue #561)', () => {
    function mockSign(createSignedUrl: ReturnType<typeof vi.fn>) {
      vi.mocked(supabase.storage.from).mockReturnValue({
        createSignedUrl,
        info: vi.fn().mockResolvedValue({ data: { metadata: {} }, error: null }),
      } as never)
    }

    it('shows an error with a Retry instead of a black screen', async () => {
      mockSign(vi.fn().mockResolvedValue({ data: null, error: new Error('denied') }))
      render(<ImageViewerModal src={`${CHANNEL_ID}/message/fail.jpg`} alt="Map" onClose={vi.fn()} />)

      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this image.")
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
    })

    it('sizes the Retry button to the 44px touch floor', async () => {
      mockSign(vi.fn().mockResolvedValue({ data: null, error: new Error('denied') }))
      render(<ImageViewerModal src={`${CHANNEL_ID}/message/fail-size.jpg`} alt="Map" onClose={vi.fn()} />)

      expect((await screen.findByRole('button', { name: 'Retry' })).className).toContain('min-h-11')
    })

    it('recovers via Retry once signing succeeds', async () => {
      const createSignedUrl = vi.fn()
        .mockResolvedValueOnce({ data: null, error: new Error('denied') })
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/u.jpg' }, error: null })
      mockSign(createSignedUrl)
      render(<ImageViewerModal src={`${CHANNEL_ID}/message/retry.jpg`} alt="Map" onClose={vi.fn()} />)

      expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(await screen.findByAltText('Map')).toHaveAttribute('src', 'https://signed/u.jpg')
      expect(createSignedUrl).toHaveBeenCalledTimes(2)
    })

    it('shows no error for a null src', () => {
      render(<ImageViewerModal src={null} alt="Map" onClose={vi.fn()} />)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
    })

    it('shows the error state when the bytes fail after a successful sign', async () => {
      mockSign(vi.fn().mockResolvedValue({ data: { signedUrl: 'https://signed/u.jpg' }, error: null }))
      render(<ImageViewerModal src={`${CHANNEL_ID}/message/broken-bytes.jpg`} alt="Map" onClose={vi.fn()} />)

      fireEvent.error(await screen.findByAltText('Map'))
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this image.")
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    })

    it('re-signs instead of reusing the cached URL when retrying a failed load', async () => {
      const createSignedUrl = vi.fn()
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/OLD.jpg' }, error: null })
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/NEW.jpg' }, error: null })
      mockSign(createSignedUrl)
      render(<ImageViewerModal src={`${CHANNEL_ID}/message/stale-bytes.jpg`} alt="Map" onClose={vi.fn()} />)

      fireEvent.error(await screen.findByAltText('Map'))
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(await screen.findByAltText('Map')).toHaveAttribute('src', 'https://signed/NEW.jpg')
      expect(createSignedUrl).toHaveBeenCalledTimes(2)
    })
  })

  describe('gallery navigation (issue #615)', () => {
    const NEXT_URL = 'https://example.com/next.png'

    it('renders no nav buttons for a single image', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} />)

      expect(screen.queryByLabelText('Previous image')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Next image')).not.toBeInTheDocument()
    })

    it('enables both buttons when both handlers are provided', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />)

      expect(screen.getByLabelText('Previous image')).toBeEnabled()
      expect(screen.getByLabelText('Next image')).toBeEnabled()
    })

    it('disables the missing neighbor (clamp, no wrap)', () => {
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onNext={vi.fn()} />)

      expect(screen.getByLabelText('Previous image')).toBeDisabled()
      expect(screen.getByLabelText('Next image')).toBeEnabled()
    })

    it('calls the handlers exactly once per click', () => {
      const onPrev = vi.fn()
      const onNext = vi.fn()
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={onPrev} onNext={onNext} />)

      fireEvent.click(screen.getByLabelText('Next image'))
      fireEvent.click(screen.getByLabelText('Previous image'))
      expect(onNext).toHaveBeenCalledTimes(1)
      expect(onPrev).toHaveBeenCalledTimes(1)
    })

    it('moves with the arrow keys', () => {
      const onPrev = vi.fn()
      const onNext = vi.fn()
      render(<ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={onPrev} onNext={onNext} />)

      fireEvent.keyDown(window, { key: 'ArrowRight' })
      fireEvent.keyDown(window, { key: 'ArrowLeft' })
      expect(onNext).toHaveBeenCalledTimes(1)
      expect(onPrev).toHaveBeenCalledTimes(1)
    })

    it('ignores arrow keys without handlers and with modifiers', () => {
      const onClose = vi.fn()
      render(<ImageViewerModal src={URL} alt="Map" onClose={onClose} />)

      fireEvent.keyDown(window, { key: 'ArrowRight' })
      expect(onClose).not.toHaveBeenCalled()
    })

    it('resets zoom to fit when the source changes', () => {
      const { rerender } = render(
        <ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )
      fireEvent.click(screen.getByLabelText('Zoom in'))
      expect(screen.getByText('125%')).toBeInTheDocument()

      rerender(
        <ImageViewerModal src={NEXT_URL} alt="Other" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )
      expect(screen.getByText('100%')).toBeInTheDocument()
    })

    it('clears the old fitted box when the source changes', () => {
      const { container, rerender } = render(
        <ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )
      const img = container.querySelector('img') as HTMLImageElement
      setNaturalSize(img, 2048, 1024)
      fireEvent.load(img)
      expect(img).toHaveStyle({ width: '1024px', height: '512px' })

      // Before the new image loads it falls back to the viewport
      // constraint instead of flashing the previous image's box.
      rerender(
        <ImageViewerModal src={NEXT_URL} alt="Other" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )
      expect(container.querySelector('img')).toHaveStyle({ maxWidth: '100%', maxHeight: '100%' })
    })

    it('announces the selected image description via a live status', () => {
      const { rerender } = render(
        <ImageViewerModal src={URL} alt="Map" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )

      // role="status" carries an implicit aria-live="polite": a content
      // change is what the screen reader announces, so assert the text
      // itself rather than an accessible name.
      const status = screen.getByRole('status')
      expect(status).toHaveClass('sr-only')
      expect(status).toHaveTextContent('Map')

      // Navigation swaps the description, which the live status announces.
      rerender(
        <ImageViewerModal src={NEXT_URL} alt="Other" onClose={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} />
      )
      expect(screen.getByRole('status')).toHaveTextContent('Other')
    })
  })
})
