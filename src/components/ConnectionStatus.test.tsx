import { useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionAnnouncer, ConnectionStatus } from './ConnectionStatus'
import { clearRealtimeStatus, reportRealtimeStatus } from '../lib/realtime'

const CHANNEL = 'connection-chip-test'

function goOnline() {
  act(() => window.dispatchEvent(new Event('online')))
}

// Mirrors the real mount split: the announcer lives in AppShell, the chip is
// swapped out on each lobby <-> channel navigation.
function ChipSwapHarness() {
  const [chipVisible, setChipVisible] = useState(true)
  return (
    <>
      <ConnectionAnnouncer />
      {chipVisible && <ConnectionStatus />}
      <button type="button" onClick={() => setChipVisible(value => !value)}>Toggle chip</button>
    </>
  )
}

describe('ConnectionStatus', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    goOnline()
    clearRealtimeStatus(CHANNEL)
  })

  it('renders nothing while connected', () => {
    render(<ConnectionStatus />)

    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps a brief reconnect silent, then shows a chip after two seconds', () => {
    vi.useFakeTimers()
    render(<ConnectionStatus />)

    act(() => reportRealtimeStatus(CHANNEL, 'CHANNEL_ERROR'))
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(1999) })
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(1) })
    const chip = screen.getByTestId('connection-chip')
    expect(chip).toHaveAttribute('data-state', 'reconnecting')
    // No live region: reconnecting needs no user action.
    expect(within(chip).queryByRole('status')).not.toBeInTheDocument()
  })

  it('hides the reconnect chip immediately on recovery', () => {
    vi.useFakeTimers()
    render(<ConnectionStatus />)

    act(() => reportRealtimeStatus(CHANNEL, 'CHANNEL_ERROR'))
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.getByTestId('connection-chip')).toBeInTheDocument()

    act(() => reportRealtimeStatus(CHANNEL, 'SUBSCRIBED'))
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()
  })

  it('restarts the delay when a channel flaps', () => {
    vi.useFakeTimers()
    render(<ConnectionStatus />)

    act(() => reportRealtimeStatus(CHANNEL, 'CHANNEL_ERROR'))
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => reportRealtimeStatus(CHANNEL, 'SUBSCRIBED'))
    act(() => reportRealtimeStatus(CHANNEL, 'CHANNEL_ERROR'))

    act(() => { vi.advanceTimersByTime(1999) })
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1) })
    expect(screen.getByTestId('connection-chip')).toHaveAttribute('data-state', 'reconnecting')
  })

  it('shows the offline chip immediately', () => {
    render(<ConnectionStatus />)

    act(() => window.dispatchEvent(new Event('offline')))

    const chip = screen.getByTestId('connection-chip')
    expect(chip).toHaveAttribute('data-state', 'offline')
    const button = within(chip).getByRole('button', { name: /you're offline/i })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    // Icon-only below sm, so the touch target still needs its own width.
    expect(button).toHaveClass('min-h-11', 'min-w-11')
  })

  it('announces offline once and keeps the same live node when the chip is swapped', () => {
    render(<ChipSwapHarness />)

    // ARIA22: the status container exists before the message arrives.
    const announcement = screen.getByRole('status')
    expect(announcement).toBeEmptyDOMElement()

    act(() => window.dispatchEvent(new Event('offline')))
    expect(announcement).toHaveTextContent("You're offline — showing saved content.")

    // Lobby -> channel -> lobby replaces the chip; the announcement must not
    // be re-announced by a fresh live-region node.
    fireEvent.click(screen.getByRole('button', { name: 'Toggle chip' }))
    expect(screen.getByRole('status')).toBe(announcement)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle chip' }))
    expect(screen.getByRole('status')).toBe(announcement)
  })

  it('does not add a second live region when the explanation opens', () => {
    render(
      <>
        <ConnectionAnnouncer />
        <ConnectionStatus />
      </>
    )
    expect(screen.getAllByRole('status')).toHaveLength(1)

    act(() => window.dispatchEvent(new Event('offline')))
    expect(screen.getAllByRole('status')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /you're offline/i }))

    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  it('shows offline immediately even while a reconnect timer is pending', () => {
    vi.useFakeTimers()
    render(<ConnectionStatus />)

    act(() => reportRealtimeStatus(CHANNEL, 'CHANNEL_ERROR'))
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => window.dispatchEvent(new Event('offline')))

    expect(screen.getByTestId('connection-chip')).toHaveAttribute('data-state', 'offline')
  })

  it('opens and closes the saved-content explanation on demand', () => {
    render(<ConnectionStatus />)
    act(() => window.dispatchEvent(new Event('offline')))

    const button = screen.getByRole('button', { name: /you're offline/i })
    expect(screen.queryByTestId('connection-details')).not.toBeInTheDocument()

    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByTestId('connection-details')
    // Portalled past the header's stacking context so a toast cannot cover it.
    expect(panel.parentElement).toBe(document.body)
    expect(panel).toHaveTextContent(/Your channel list, rooms, and recent messages are saved/)
    expect(panel).toHaveTextContent(/Sending needs a connection/)

    // Clicking the explanation itself keeps it open.
    fireEvent.mouseDown(panel)
    expect(screen.getByTestId('connection-details')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('connection-details')).not.toBeInTheDocument()
    expect(button).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(button)
    expect(screen.getByTestId('connection-details')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByTestId('connection-details')).not.toBeInTheDocument()
  })

  it('resets the popover when the connection returns', () => {
    render(<ConnectionStatus />)
    act(() => window.dispatchEvent(new Event('offline')))
    fireEvent.click(screen.getByRole('button', { name: /you're offline/i }))
    expect(screen.getByTestId('connection-details')).toBeInTheDocument()

    act(() => window.dispatchEvent(new Event('online')))
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()

    act(() => window.dispatchEvent(new Event('offline')))
    expect(screen.getByRole('button', { name: /you're offline/i })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('connection-details')).not.toBeInTheDocument()
  })

  it('stays hidden in the automated prerender browser (issue #643)', () => {
    ;(window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__ = true
    render(
      <>
        <ConnectionAnnouncer />
        <ConnectionStatus />
      </>
    )
    act(() => window.dispatchEvent(new Event('offline')))

    // The chip is transient client UI and stays out of the snapshot. The
    // announcer's empty container is part of both renders (hydration-safe);
    // only its text appears once the client takes over.
    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()
    const announcement = screen.getByRole('status')
    expect(announcement).toHaveTextContent("You're offline — showing saved content.")
    delete (window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__
  })
})
