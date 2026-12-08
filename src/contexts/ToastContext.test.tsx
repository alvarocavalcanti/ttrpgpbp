import { useState } from 'react'
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ToastProvider, useToast } from './ToastContext'

const TestComponent = () => {
  const { addToast } = useToast()
  return (
    <div>
      <button type="button" onClick={() => addToast('Success!', 'success')}>Add Success</button>
      <button type="button" onClick={() => addToast('Error!', 'error')}>Add Error</button>
      <button type="button" onClick={() => addToast('Info!', 'info')}>Add Info</button>
      <button type="button" onClick={() => {
         addToast('Success 1', 'success');
         addToast('Success 2', 'success');
         addToast('Success 3', 'success');
         addToast('Success 4', 'success');
         addToast('Success 5', 'success');
         addToast('Success 6', 'success');
      }}>Add Many</button>
    </div>
  )
}

describe('ToastContext', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('throws error when used outside provider', () => {
    // Suppress console.error for expected React error
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<TestComponent />)).toThrow('useToast must be used within a ToastProvider')
    spy.mockRestore()
  })

  it('adds and renders toasts with correct types', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Success').click() })
    expect(screen.getByText('Success!')).toBeInTheDocument()

    act(() => { screen.getByText('Add Error').click() })
    expect(screen.getByText('Error!')).toBeInTheDocument()

    act(() => { screen.getByText('Add Info').click() })
    expect(screen.getByText('Info!')).toBeInTheDocument()
  })

  it('auto-dismisses a success toast after 3 seconds', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Success').click() })
    expect(screen.getByText('Success!')).toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.queryByText('Success!')).not.toBeInTheDocument()
  })

  it('keeps an error on screen long enough to read', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Error').click() })

    act(() => { vi.advanceTimersByTime(5999) })
    expect(screen.getByText('Error!')).toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(1) })
    expect(screen.queryByText('Error!')).not.toBeInTheDocument()
  })

  it('lets an error be dismissed before its timer runs out', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Error').click() })
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => { screen.getByRole('button', { name: 'Close' }).click() })

    expect(screen.queryByText('Error!')).not.toBeInTheDocument()
    // The cleared timer must not resurrect or leak past the dismissal.
    act(() => { vi.advanceTimersByTime(6000) })
    expect(screen.queryByText('Error!')).not.toBeInTheDocument()
  })

  it('stacks toasts below the header, clear of the message composer', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    const container = screen.getByTestId('toast-container')
    expect(container).toHaveClass('top-20')
    expect(container).toHaveClass('right-4')
    // 12rem total reserves the top offset plus the composer at the bottom.
    expect(container).toHaveClass('max-h-[calc(100dvh-12rem)]')
    expect(container).not.toHaveClass('bottom-4')
  })

  it('removes toast when close button is clicked', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Success').click() })
    expect(screen.getByText('Success!')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Close' })).toHaveClass('min-h-11', 'min-w-11')
    act(() => { screen.getByRole('button', { name: 'Close' }).click() })
    expect(screen.queryByText('Success!')).not.toBeInTheDocument()

    // timer for the removed toast should be cleared
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.queryByText('Success!')).not.toBeInTheDocument()
  })

  it('limits to 5 toasts', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    act(() => { screen.getByText('Add Many').click() })

    // It should have 2 through 6
    expect(screen.queryByText('Success 1')).not.toBeInTheDocument()
    expect(screen.getByText('Success 2')).toBeInTheDocument()
    expect(screen.getByText('Success 6')).toBeInTheDocument()
  })

  it('exposes a test-only seam to raise toasts from E2E', () => {
    const { unmount } = render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    const seam = (window as typeof window & { __toast?: (message: string, type?: 'success' | 'error' | 'info') => void }).__toast
    expect(seam).toBeTypeOf('function')

    act(() => { seam?.('From the seam', 'info') })
    expect(screen.getByText('From the seam')).toBeInTheDocument()

    unmount()
    expect((window as typeof window & { __toast?: unknown }).__toast).toBeUndefined()
  })

  it('provides a referentially stable context value across toast state changes', () => {
    const captured: ReturnType<typeof useToast>[] = []

    const Probe = () => {
      captured.push(useToast())
      const [n, setN] = useState(0)
      return <button type="button" onClick={() => setN(n + 1)}>Rerender {n}</button>
    }

    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>
    )
    expect(captured).toHaveLength(1)

    const addToast = captured[0].addToast

    act(() => { addToast('One', 'success') })
    act(() => { addToast('Two', 'info') })
    expect(screen.getByText('One')).toBeInTheDocument()
    expect(screen.getByText('Two')).toBeInTheDocument()

    // auto-dismiss fires removeToast internally
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.queryByText('One')).not.toBeInTheDocument()

    // stable value + stable children identity: Probe must not re-render on toast churn
    expect(captured).toHaveLength(1)

    // forced Probe re-render still observes the same context object
    act(() => { screen.getByText('Rerender 0').click() })
    expect(captured).toHaveLength(2)
    expect(Object.is(captured[1], captured[0])).toBe(true)
  })
})
