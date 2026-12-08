import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw, WifiOff } from 'lucide-react'
import { useRealtimeStatus } from '../lib/realtime'
import { isPrerender } from '../lib/automation'
import { useEscapeToClose } from '../hooks/useEscapeToClose'

// Passive connection state, shown in the app header (issue #882). A toast is
// wrong for a condition that resolves itself: a sub-second drop, a room switch,
// or a resubscribe must not interrupt. Reconnecting stays invisible until it
// has persisted, while Offline is durable (sending is blocked, content is
// saved) and gets a persistent chip whose popover carries the explanation.
//
// The delay lives here, not in lib/realtime: that store reports every channel
// transition honestly, and presentation owns the hysteresis.
const RECONNECT_DELAY_MS = 2000
// w-72 at the default root size; measured again so the panel still fits when
// the text-size setting scales the root font.
const POPOVER_REM = 18

// One owner for the polite announcement, mounted in AppShell. The chips are
// swapped on every lobby <-> channel navigation (AppNav is null on a channel),
// so an announcer inside a chip would repeat the sentence on each mount.
// The status container is part of the first render on both sides — empty while
// connected — so ARIA22 is satisfied and hydration matches the prerendered
// snapshot (the store's server snapshot is Connected).
export function ConnectionAnnouncer() {
  const status = useRealtimeStatus()

  return (
    <span role="status" aria-live="polite" className="sr-only">
      {status === 'Offline' ? "You're offline — showing saved content. Open the offline status for details." : ''}
    </span>
  )
}

export function ConnectionStatus() {
  const status = useRealtimeStatus()
  const [showReconnecting, setShowReconnecting] = useState(false)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (status !== 'Reconnecting') {
      setShowReconnecting(false)
      return
    }
    const timer = setTimeout(() => setShowReconnecting(true), RECONNECT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [status])

  // The chip stays mounted between drops, so the popover must be reset
  // explicitly or it reopens pre-expanded after the connection returns.
  useEffect(() => {
    if (status !== 'Offline') setOpen(false)
  }, [status])

  // The panel is portalled to <body> so neither the header's stacking context
  // nor the channel's fixed shell can put it under the toast stack. Placing it
  // from the button's rect and clamping the left edge keeps the whole panel on
  // screen at 360px, where it does not fit under the chip itself.
  useEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const width = Math.min(POPOVER_REM * rem, window.innerWidth - 16)
      const next = {
        top: rect.bottom + 8,
        left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
        width,
      }
      // Scroll is listened to in capture: keep the same object when nothing
      // moved, so the panel does not re-render on every scroll frame.
      setPosition(prev =>
        prev && prev.top === next.top && prev.left === next.left && prev.width === next.width ? prev : next,
      )
    }
    place()
    window.addEventListener('resize', place)
    // Capture so the channel timeline's own scroll container also re-anchors it.
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  // Outside-close covers both the trigger and the portalled panel; the shared
  // hook only knows one root.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
    }
  }, [open])

  useEscapeToClose(() => setOpen(false), open)

  // Transient client-only UI must stay out of the SEO prerender snapshot
  // (issue #643), same as the card it replaces.
  if (isPrerender()) return null

  const offline = status === 'Offline'
  if (!offline && !(status === 'Reconnecting' && showReconnecting)) return null

  return (
    <div
      ref={wrapperRef}
      data-testid="connection-chip"
      data-state={offline ? 'offline' : 'reconnecting'}
      className="inline-flex shrink-0"
    >
      {offline ? (
        <>
          <button
            ref={buttonRef}
            type="button"
            aria-label="You're offline — showing saved content"
            aria-expanded={open}
            aria-controls="connection-details"
            onClick={() => setOpen(value => !value)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 text-sm font-medium text-amber-900 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100 dark:hover:bg-amber-900"
          >
            <WifiOff aria-hidden="true" className="w-5 h-5 flex-shrink-0" />
            <span className="hidden sm:inline">Offline</span>
          </button>
          {open && position && createPortal(
            <div
              ref={panelRef}
              id="connection-details"
              data-testid="connection-details"
              style={{ top: position.top, left: position.left, width: position.width }}
              className="fixed z-[60] rounded-lg border border-surface-200 bg-white p-3 text-xs text-surface-600 shadow-xl dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300"
            >
              <ul className="space-y-1">
                <li>Your channel list, rooms, and recent messages are saved on this device after you open them once.</li>
                <li>New messages, edits, and reactions sync when you reconnect.</li>
                <li>Sending needs a connection. A message sent while offline shows Retry — your text stays in the composer.</li>
              </ul>
            </div>,
            document.body,
          )}
        </>
      ) : (
        // Reconnecting needs no user action and must never be a live region:
        // brief drops are silent, and a sustained one is a quiet ambient hint.
        <>
          <span className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-surface-500 dark:text-surface-400">
            <RefreshCw className="w-5 h-5 flex-shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            <span className="hidden sm:inline">Reconnecting</span>
          </span>
          <span className="sr-only sm:hidden">Reconnecting</span>
        </>
      )}
    </div>
  )
}
