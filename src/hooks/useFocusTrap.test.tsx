import { render, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { useFocusTrap } from './useFocusTrap'

function TrapDialog({ onClose }: { onClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref)
  return (
    <div>
      <button type="button" onClick={onClose}>Trigger</button>
      <div ref={ref} role="dialog" aria-modal="true">
        <button type="button">First</button>
        <button type="button">Middle</button>
        <button type="button">Last</button>
      </div>
    </div>
  )
}

describe('useFocusTrap', () => {
  it('moves initial focus into the dialog', () => {
    const { getByRole } = render(<TrapDialog />)
    expect(getByRole('button', { name: 'First' })).toHaveFocus()
  })

  it('moves initial focus without scrolling any ancestor (#436)', () => {
    // Regression test for #436: the channel sidebar is always mounted and
    // translated off-screen when closed, inside an overflow-hidden container.
    // A plain focus() made the browser scroll that container horizontally to
    // reveal the focused item — the viewport drift (Safari PWA) and the
    // instant container scroll that read as "no sidebar animation, chat
    // slides the other way" (Chrome mobile). preventScroll stops it.
    const spy = vi.spyOn(HTMLElement.prototype, 'focus')
    render(<TrapDialog />)
    expect(spy).toHaveBeenCalledWith({ preventScroll: true })
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
    spy.mockRestore()
  })

  it('does not steal focus when the surface already focused something inside', () => {
    function AutofocusDialog() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return (
        <div ref={ref} role="dialog">
          <button type="button" autoFocus>Input</button>
        </div>
      )
    }
    const { getByRole } = render(<AutofocusDialog />)
    expect(getByRole('button', { name: 'Input' })).toHaveFocus()
  })

  it('wraps Tab from the last focusable to the first', () => {
    const { getByRole } = render(<TrapDialog />)
    getByRole('button', { name: 'Last' }).focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(getByRole('button', { name: 'First' })).toHaveFocus()
  })

  it('wraps Shift+Tab from the first focusable to the last', () => {
    const { getByRole } = render(<TrapDialog />)
    getByRole('button', { name: 'First' }).focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(getByRole('button', { name: 'Last' })).toHaveFocus()
  })

  it('pulls focus back in when it lands outside the dialog', () => {
    const { getByRole } = render(<TrapDialog />)
    getByRole('button', { name: 'Trigger' }).focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(getByRole('button', { name: 'First' })).toHaveFocus()
  })

  it('restores focus to the trigger on unmount', () => {
    function Wrapper({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return (
        <div>
          <button type="button">Trigger</button>
          {open && (
            <div ref={ref} role="dialog">
              <button type="button">First</button>
            </div>
          )}
        </div>
      )
    }
    const { getByRole, rerender } = render(<Wrapper open={false} />)
    const trigger = getByRole('button', { name: 'Trigger' })
    trigger.focus()
    rerender(<Wrapper open />)
    rerender(<Wrapper open={false} />)
    expect(trigger).toHaveFocus()
  })

  it('engages when enabled flips true and restores focus when it flips back', () => {
    function Drawer({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref, open)
      return (
        <div>
          <button type="button">Trigger</button>
          <div ref={ref} data-testid="drawer">
            <button type="button">First</button>
          </div>
        </div>
      )
    }
    // Always-mounted drawer (translated off-screen when closed): the trap
    // must engage only while `enabled`/`open` is true, then hand focus back.
    const { getByRole, getByTestId, rerender } = render(<Drawer open={false} />)
    const trigger = getByRole('button', { name: 'Trigger' })
    trigger.focus()
    rerender(<Drawer open />)
    expect(getByRole('button', { name: 'First' })).toHaveFocus()
    expect(getByTestId('drawer')).toContainElement(document.activeElement as HTMLElement)
    rerender(<Drawer open={false} />)
    expect(trigger).toHaveFocus()
  })

  it('leaves focus alone when it moved outside the dialog before closing', () => {
    // Regression: the composer's formatting sheet applies a format, which
    // focuses the textarea on purpose, then closes. Restoring the trigger on
    // teardown would take focus back out of the message box.
    function Wrapper({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return (
        <div>
          <button type="button">Trigger</button>
          <button type="button">Elsewhere</button>
          {open && (
            <div ref={ref} role="dialog">
              <button type="button">First</button>
            </div>
          )}
        </div>
      )
    }
    const { getByRole, rerender } = render(<Wrapper open={false} />)
    const trigger = getByRole('button', { name: 'Trigger' })
    trigger.focus()
    rerender(<Wrapper open />)
    const elsewhere = getByRole('button', { name: 'Elsewhere' })
    elsewhere.focus()
    rerender(<Wrapper open={false} />)
    expect(elsewhere).toHaveFocus()
    expect(trigger).not.toHaveFocus()
  })

  it('restores focus without scrolling ancestors (#731)', () => {
    function Drawer({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref, open)
      return (
        <div>
          <button type="button">Trigger</button>
          <div ref={ref}>
            <button type="button">First</button>
          </div>
        </div>
      )
    }
    const { getByRole, rerender } = render(<Drawer open={false} />)
    const trigger = getByRole('button', { name: 'Trigger' })
    trigger.focus()
    rerender(<Drawer open />)
    // Regression test for #731: a modal's teardown hands focus back with a
    // bare focus(), so a trigger that now sits in a closed, translated
    // drawer scrolls the overflow-hidden root into view — the drawer looked
    // re-opened even though its open state was false. Matches the open path
    // (#436).
    const spy = vi.spyOn(HTMLElement.prototype, 'focus')
    rerender(<Drawer open={false} />)
    expect(spy).toHaveBeenCalledWith({ preventScroll: true })
    expect(trigger).toHaveFocus()
    spy.mockRestore()
  })

  it('skips elements hidden or inside aria-hidden subtrees', () => {
    function DialogWithHidden() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return (
        <div ref={ref} role="dialog">
          <button type="button" hidden>Hidden</button>
          <div aria-hidden="true">
            <button type="button">Backdrop</button>
          </div>
          <button type="button">Visible</button>
        </div>
      )
    }
    const { getByRole } = render(<DialogWithHidden />)
    expect(getByRole('button', { name: 'Visible' })).toHaveFocus()
    getByRole('button', { name: 'Visible' }).focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(getByRole('button', { name: 'Visible' })).toHaveFocus()
  })

  it('focuses the container itself when it has no focusable children', () => {
    function EmptyDialog() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return <div ref={ref} role="dialog" data-testid="empty" />
    }
    const { getByTestId } = render(<EmptyDialog />)
    expect(getByTestId('empty')).toHaveFocus()
  })

  it('leaves other keys alone', () => {
    const { getByRole } = render(<TrapDialog />)
    const last = getByRole('button', { name: 'Last' })
    last.focus()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(last).toHaveFocus()
  })

  it('defers to a nested dialog when focus sits inside it', () => {
    function NestedDialogs() {
      const outerRef = useRef<HTMLDivElement>(null)
      const innerRef = useRef<HTMLDivElement>(null)
      useFocusTrap(outerRef)
      useFocusTrap(innerRef)
      return (
        <div ref={outerRef} role="dialog" data-testid="outer">
          <button type="button">Outer First</button>
          <div ref={innerRef} role="dialog" data-testid="inner">
            <button type="button">Inner First</button>
            <button type="button">Inner Last</button>
          </div>
        </div>
      )
    }
    const { getByRole } = render(<NestedDialogs />)
    // Simulate the picker having been opened: Shift+Tab from the inner's
    // first element must wrap within the inner dialog. Without the nested
    // guard the outer trap re-handles the same event (Inner Last is also the
    // outer's last focusable) and yanks focus to Outer First.
    getByRole('button', { name: 'Inner First' }).focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(getByRole('button', { name: 'Inner Last' })).toHaveFocus()
  })

  it('defers to a stacked dialog outside the container (portaled viewer over a drawer)', () => {
    // The member-list drawer traps focus, but its portrait viewer is portaled
    // to <body> and is therefore not a descendant of the drawer. Tab inside
    // the viewer must not be pulled back into the drawer.
    function DrawerAndViewer() {
      const drawerRef = useRef<HTMLDivElement>(null)
      useFocusTrap(drawerRef)
      return (
        <>
          <div ref={drawerRef} data-testid="drawer">
            <button type="button">Drawer First</button>
            <button type="button">Drawer Last</button>
          </div>
          <div role="dialog" data-testid="viewer">
            <button type="button">Zoom out</button>
            <button type="button">Close</button>
          </div>
        </>
      )
    }
    render(<DrawerAndViewer />)
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' })
    zoomOut.focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(zoomOut).toHaveFocus()
  })

  it('skips focusables inside a hidden subtree', () => {
    // Tabs keep every panel mounted and mark the inactive ones `hidden`. Those
    // controls are out of the tab order, so the trap must ignore them too —
    // otherwise the wrap check compares against a control that can never take
    // focus and Tab from the last visible control leaves the dialog.
    function TabbedDialog() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref)
      return (
        <div ref={ref} role="dialog">
          <div role="tabpanel">
            <button type="button">Visible First</button>
            <button type="button">Visible Last</button>
          </div>
          <div role="tabpanel" hidden>
            <button type="button">Inactive First</button>
            <button type="button">Inactive Last</button>
          </div>
        </div>
      )
    }
    const { getByRole } = render(<TabbedDialog />)
    getByRole('button', { name: 'Visible Last' }).focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(getByRole('button', { name: 'Visible First' })).toHaveFocus()

    getByRole('button', { name: 'Visible First' }).focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(getByRole('button', { name: 'Visible Last' })).toHaveFocus()
  })

  it('cleans up the keydown listener on unmount', () => {
    const { unmount } = render(<TrapDialog />)
    const spy = vi.spyOn(window, 'removeEventListener')
    unmount()
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function))
    spy.mockRestore()
  })
})
