import { useEffect, type RefObject } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

// Traps Tab/Shift+Tab within the dialog container and restores focus to the
// trigger element on unmount — the focus half of the ARIA dialog contract
// (UX audit #345). Pair with useEscapeToClose, which covers the Escape half.
//
// `enabled` gates surfaces that stay mounted while visually closed (drawers
// translated off-screen): pass the open flag so the trap only engages while
// the surface is actually shown. Refs don't retrigger effects, so a plain
// ref.flip inside an always-mounted parent would never engage the trap.
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const container = containerRef.current
    if (!container) return

    const previouslyFocused = document.activeElement as HTMLElement | null

    const focusables = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        // `hidden` on an ancestor (e.g. an inactive tab panel) removes the
        // element from the tab order, so the trap must not count it either —
        // otherwise Tab from the last visible control fails to wrap.
        (el) => el.closest('[hidden]') === null && el.closest('[aria-hidden="true"]') === null
      )

    // Move focus into the dialog unless the surface already did (e.g. a
    // search modal that focuses its input on mount). preventScroll keeps the
    // browser from scrolling the nearest scrollable ancestor to reveal the
    // focused element — for always-mounted drawers translated off-screen this
    // would yank the container's scroll position sideways (issue #436).
    if (!container.contains(document.activeElement)) {
      const first = focusables()[0]
      if (first) {
        first.focus({ preventScroll: true })
      } else {
        container.tabIndex = -1
        container.focus({ preventScroll: true })
      }
    }

    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const active = document.activeElement
      // Defer to an innermost nested dialog's own trap: when focus sits
      // inside a nested [role="dialog"] (e.g. IconPicker inside
      // NpcManagementModal), both traps receive the same Tab event and the
      // outer one would yank focus out of the inner cycle.
      // Defer to an innermost nested or stacked dialog's own trap. A portaled
      // dialog lives outside `container`, so check the focused element's DOM
      // ancestry: a drawer trap must not yank Tab out of a viewer above it.
      // A dialog that merely wraps the container (panel inside a dialog) is
      // this trap's own surface and still handled below.
      const activeDialog = active instanceof HTMLElement ? active.closest('[role="dialog"]') : null
      if (activeDialog && !activeDialog.contains(container)) return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const inside = active instanceof HTMLElement && container.contains(active)
      if (e.shiftKey) {
        if (!inside || active === first) {
          e.preventDefault()
          last.focus()
        }
      } else if (!inside || active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      window.removeEventListener('keydown', handler)
      // Hand focus back only when it is still ours to give: it fell back to the
      // page (dialog removed under a focused control, Escape) or never left.
      // A control that took focus on purpose — the composer applying a format —
      // keeps it instead of losing it to the trigger.
      const active = document.activeElement
      if (!active || active === document.body || container.contains(active)) {
        // preventScroll matches the open path above: a trigger inside an
        // off-screen drawer (closed for a modal) would otherwise scroll the
        // overflow-hidden root into view, making the drawer look re-opened (#731).
        previouslyFocused?.focus({ preventScroll: true })
      }
    }
  }, [containerRef, enabled])
}
