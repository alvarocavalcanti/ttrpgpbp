import { useEffect, useRef, useState } from 'react'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useSignedImageUrl } from '../hooks/useSignedImageUrl'

// Zoom levels: 1 = fit-to-viewport (images are never upscaled past fit),
// 8 = 800%. The +/- buttons step zoom by a factor of ZOOM_STEP.
const ZOOM_MIN = 1
const ZOOM_MAX = 8
const ZOOM_STEP = 1.25
const DOUBLE_TAP_MS = 300
// Mouse drag-to-pan tuning: ignore sub-pixel jitter so a plain click never
// scrolls the image, and ignore a double-click that immediately follows a
// drag (panning twice must not count as "fit it back").
const DRAG_MOVE_THRESHOLD = 3
const DOUBLE_CLICK_SUPPRESS_MS = 600

const BTN =
  'flex h-11 w-11 items-center justify-center rounded text-xl text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'

interface ImageViewerModalProps {
  /** Raw stored value (bucket path or URL); resolved via useSignedImageUrl's cache. */
  src: string | null | undefined
  alt: string
  onClose: () => void
  /**
   * Gallery navigation (issue #615). Pass only the neighbors that exist —
   * an absent handler renders its button disabled (clamp, no wrap).
   * Omit both for a single image: no buttons, no arrow keys.
   */
  onPrev?: () => void
  onNext?: () => void
  /** Extra classes for the fullscreen image (e.g. invert a black icon). */
  imageClassName?: string
}

// Fullscreen image viewer for channel message images (issue #458). Fits the
// image to the viewport on load, +/- zoom controls, native-scroll panning
// when zoomed, pinch to zoom on touch devices, double-tap/double-click
// resets to fit. Escape and the X button close. Optional prev/next moves
// between gallery images (issue #615).
export function ImageViewerModal({ src, alt, onClose, onPrev, onNext, imageClassName }: ImageViewerModalProps) {
  const { src: resolved, loading, error, retry } = useSignedImageUrl(src)
  const dialogRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pinch = useRef<{ dist: number; zoom: number } | null>(null)
  const lastTap = useRef(0)
  // Drag state lives in a ref, not React state, so a pointer move mutates the
  // scroll offsets directly instead of re-rendering the whole viewer per frame.
  // Only the grab/grabbing cursor needs a render.
  const drag = useRef<{
    pointerId: number
    x: number
    y: number
    left: number
    top: number
    moved: boolean
  } | null>(null)
  const lastDragEnd = useRef(0)
  const [isDragging, setIsDragging] = useState(false)
  const [zoom, setZoom] = useState(ZOOM_MIN)
  // Intrinsic size is the single source of truth; the displayed fit is
  // derived from it and the live viewport so rotate/resize re-fits (issue
  // #519). The zoom multiplier is kept across resizes — it re-applies to the
  // new fit instead of fighting the user mid-inspection.
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  // A signed URL is no guarantee the bytes fetch: the object may be gone or
  // the transfer may fail. A native image-load failure shows the same error
  // branch as a signing failure (issue #561 review).
  const [imgError, setImgError] = useState(false)
  // A new source clears a previous image-load failure, drops the old
  // intrinsic size (so the next image fits fresh instead of flashing the
  // previous box — issue #615 navigation), and resets zoom to fit.
  useEffect(() => {
    setImgError(false)
    setNatural(null)
    setZoom(ZOOM_MIN)
  }, [src])
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }))

  useEscapeToClose(onClose)
  useFocusTrap(dialogRef)

  // Gallery navigation (issue #615): ArrowLeft/ArrowRight move between
  // images. Attached only when a neighbor exists; single-image callers
  // pass no handlers and keep today's behavior. Modifier combos are left
  // alone — the dialog has no text inputs to guard for.
  useEffect(() => {
    if (!onPrev && !onNext) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft') onPrev?.()
      else if (e.key === 'ArrowRight') onNext?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onPrev, onNext])

  // Not debounced: resize is cheap (one guarded setState) and `resize` fires
  // on orientation change too, so no second listener. If mobile browser-chrome
  // moves (dynamic `innerHeight`) ever prove jumpy, debounce here or read
  // `visualViewport` instead.
  useEffect(() => {
    const onResize = () =>
      setViewport((prev) =>
        prev.w === window.innerWidth && prev.h === window.innerHeight
          ? prev
          : { w: window.innerWidth, h: window.innerHeight },
      )
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
  const resetZoom = () => setZoom(ZOOM_MIN)

  // Displayed size = natural size x fitScale, and zoom multiplies from there.
  // The dialog fills the viewport (fixed inset-0), so the window is the
  // container and the math stays testable without layout.
  const fit = (() => {
    if (!natural) return null
    const scale = Math.min(1, viewport.w / natural.w, viewport.h / natural.h)
    return { w: natural.w * scale, h: natural.h * scale }
  })()

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget
    if (!w || !h) return
    setNatural({ w, h })
  }

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      pinch.current = {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        zoom,
      }
    }
  }

  const onTouchMove = (e: React.TouchEvent) => {
    if (!pinch.current || e.touches.length !== 2) return
    const [a, b] = [e.touches[0], e.touches[1]]
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    if (pinch.current.dist > 0) {
      setZoom(clamp(pinch.current.zoom * (dist / pinch.current.dist)))
    }
  }

  const onTouchEnd = (e: React.TouchEvent) => {
    if (pinch.current && e.touches.length < 2) {
      pinch.current = null
      return
    }
    // Single-finger tap inside the double-tap window resets to fit.
    if (e.touches.length === 0 && e.changedTouches.length === 1) {
      const now = Date.now()
      if (now - lastTap.current < DOUBLE_TAP_MS) resetZoom()
      lastTap.current = now
    }
  }

  // Mouse-only drag-to-pan. Touch and pen keep the browser's native scroll and
  // pinch (the container's touchAction), so this path never competes with them.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    // Capturing on this container sends the click to it, so a press that
    // starts on the error-state Retry must not begin a drag.
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea, [role="button"]')) return
    const el = scrollRef.current
    if (!el) return
    drag.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
    }
    setIsDragging(true)
    // Keep receiving moves outside the container. jsdom and older engines may
    // not implement capture; a failure must not abort the drag.
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* pointer capture unsupported */
    }
  }

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || e.pointerId !== state.pointerId) return
    drag.current = null
    setIsDragging(false)
    if (state.moved) lastDragEnd.current = Date.now()
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* pointer capture unsupported */
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const el = scrollRef.current
    if (!state || !el || e.pointerId !== state.pointerId) return
    // A release outside the window can swallow pointerup; without this the
    // next hover would keep panning with no button held.
    if (e.buttons === 0) {
      endDrag(e)
      return
    }
    const dx = e.clientX - state.x
    const dy = e.clientY - state.y
    if (!state.moved) {
      if (Math.hypot(dx, dy) <= DRAG_MOVE_THRESHOLD) return
      state.moved = true
    }
    el.scrollLeft = state.left - dx
    el.scrollTop = state.top - dy
  }

  const onDoubleClick = () => {
    // A double-click right after a drag is two pans, not a fit request (the
    // browser synthesizes dblclick from the two drag-ending clicks).
    if (Date.now() - lastDragEnd.current < DOUBLE_CLICK_SUPPRESS_MS) return
    resetZoom()
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 bg-black/90"
    >
      {/* Screen-reader announcement for gallery navigation (issue #615
          review): focus stays on the Previous/Next button when the image
          changes, so the new description is announced via this live status.
          role="status" carries an implicit aria-live="polite". */}
      <div role="status" className="sr-only">
        {alt}
      </div>
      <div className="absolute right-0 top-0 z-10 flex items-center gap-1 rounded-bl bg-black/50 p-2">
        <button
          type="button"
          aria-label="Zoom out"
          className={BTN}
          onClick={() => setZoom((z) => clamp(z / ZOOM_STEP))}
        >
          −
        </button>
        <span aria-live="polite" className="w-14 text-center text-sm text-white">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          className={BTN}
          onClick={() => setZoom((z) => clamp(z * ZOOM_STEP))}
        >
          +
        </button>
        <button type="button" aria-label="Close" className={BTN} onClick={onClose}>
          ✕
        </button>
      </div>
      {/* Gallery navigation (issue #615): side buttons, vertically centered
          and above the scroll container so panning never swallows the tap.
          A missing handler renders its button disabled (clamp, no wrap). */}
      {(onPrev || onNext) && (
        <>
          <button
            type="button"
            aria-label="Previous image"
            disabled={!onPrev}
            onClick={onPrev}
            className={`${BTN} absolute left-2 top-1/2 z-10 -translate-y-1/2 bg-black/50 disabled:opacity-30`}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next image"
            disabled={!onNext}
            onClick={onNext}
            className={`${BTN} absolute right-2 top-1/2 z-10 -translate-y-1/2 bg-black/50 disabled:opacity-30`}
          >
            ›
          </button>
        </>
      )}
      <div
        ref={scrollRef}
        className={`h-full w-full select-none overflow-auto ${
          zoom > ZOOM_MIN ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        style={{ touchAction: 'pan-x pan-y' }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={onDoubleClick}
      >
        {loading && (
          <div className="flex h-full items-center justify-center">
            <div
              className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white"
              role="status"
              aria-label="Loading image"
            />
          </div>
        )}
        {(error || imgError) && !loading && (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
            <p className="text-sm text-white">Couldn't load this image.</p>
            <button
              type="button"
              onClick={() => { setImgError(false); retry() }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-white/40 px-4 py-2 text-sm font-medium text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              Retry
            </button>
          </div>
        )}
        {resolved && !loading && (
          <img
            src={resolved}
            alt={alt}
            onLoad={handleLoad}
            onError={() => setImgError(true)}
            draggable={false}
            className={`mx-auto block select-none ${imageClassName ?? ''}`}
            // Auto margins center without clipping when zoomed past the
            // viewport (flex centering in a scroll container clips the top).
            // maxWidth: none clears Tailwind Preflight's `img { max-width:
            // 100% }`, which otherwise clamps the zoomed width at the viewport
            // while the height keeps growing — stretching the image instead of
            // letting it spill out for scroll-panning (issue #519).
            style={
              fit
                ? { width: fit.w * zoom, height: fit.h * zoom, maxWidth: 'none' }
                : { maxWidth: '100%', maxHeight: '100%' }
            }
          />
        )}
      </div>
    </div>
  )
}
