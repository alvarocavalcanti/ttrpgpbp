import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ActivePlayerModal } from './ActivePlayerModal'
import { useActivePlayers } from './useActivePlayers'

vi.mock('./useActivePlayers', () => ({
  useActivePlayers: vi.fn()
}))

const mockSetActivePlayers = vi.fn().mockResolvedValue(null)

describe('ActivePlayerModal', () => {
  const members: any[] = [
    { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } },
    { id: 'm2', user_id: 'u2', character_name: 'Archer', profile: { display_name: 'P2' } },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    mockSetActivePlayers.mockResolvedValue(null)
    vi.mocked(useActivePlayers).mockReturnValue({ setActivePlayers: mockSetActivePlayers } as any)
  })

  it('renders members with character and display names', () => {
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByLabelText('Close active player')).toHaveClass('min-h-11', 'min-w-11')
    expect(screen.getByText('Hero')).toBeInTheDocument()
    expect(screen.getByText('P1')).toBeInTheDocument()
    expect(screen.getByText('Archer')).toBeInTheDocument()
    expect(screen.getByText('P2')).toBeInTheDocument()
  })

  it('pre-checks the currently active players', () => {
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={['u1']} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByRole('checkbox', { name: /Hero/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Archer/ })).not.toBeChecked()
  })

  it('toggles selection and saves the new active players via the RPC', async () => {
    const onSaved = vi.fn()
    const onClose = vi.fn()
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={onClose} onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('checkbox', { name: /Hero/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Archer/ }))
    fireEvent.click(screen.getByRole('button', { name: /Save/i }))

    await waitFor(() => {
      expect(mockSetActivePlayers).toHaveBeenCalledWith('c1', ['u1', 'u2'])
      expect(onSaved).toHaveBeenCalled()
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('shows an error and keeps the modal open when the RPC returns an error', async () => {
    mockSetActivePlayers.mockResolvedValue(new Error('denied'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onClose = vi.fn()
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={onClose} onSaved={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /Save/i }))

    await screen.findByRole('alert')
    expect(screen.getByText('Failed to save active players.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('retries the save from the error state', async () => {
    mockSetActivePlayers
      .mockResolvedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(null)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onSaved = vi.fn()
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={['u1']} onClose={vi.fn()} onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('button', { name: /Save/i }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled()
      expect(mockSetActivePlayers).toHaveBeenCalledTimes(2)
    })
  })

  it('shows an empty state when there are no members', () => {
    render(<ActivePlayerModal channelId="c1" members={[]} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByText('No other players in this channel yet.')).toBeInTheDocument()
  })

  it('lists players by character name case-insensitively (#571)', () => {
    const unordered: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Zara', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'arden', profile: { display_name: 'P2' } },
      { id: 'm3', user_id: 'u3', character_name: 'Bobby', profile: { display_name: 'P3' } },
    ]
    render(<ActivePlayerModal channelId="c1" members={unordered} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />)

    // The checkbox accessible name comes from the wrapping label, so its DOM
    // order is the rendered roster order.
    const labels = screen.getAllByRole('checkbox').map(c => (c.closest('label') as HTMLElement).textContent)
    expect(labels).toEqual([
      expect.stringContaining('arden'),
      expect.stringContaining('Bobby'),
      expect.stringContaining('Zara'),
    ])
  })

  // #743: the picker shows the channel portrait, then the account picture,
  // then the character initial.
  it('shows the channel portrait, then the account picture, then the initial', () => {
    const withPortrait: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', character_avatar_url: 'https://example.com/portrait.png', profile: { display_name: 'P1', avatar_url: 'https://example.com/account.png' } },
    ]
    const { container: portrait } = render(
      <ActivePlayerModal channelId="c1" members={withPortrait} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />
    )
    expect(portrait.querySelector('img[src="https://example.com/portrait.png"]')).not.toBeNull()
    expect(portrait.querySelector('img[src="https://example.com/account.png"]')).toBeNull()

    const withAccount: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1', avatar_url: 'https://example.com/account.png' } },
    ]
    const { container: account } = render(
      <ActivePlayerModal channelId="c1" members={withAccount} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />
    )
    expect(account.querySelector('img[src="https://example.com/account.png"]')).not.toBeNull()

    const { container: initial } = render(
      <ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />
    )
    expect(initial.querySelector('img')).toBeNull()
    // The initials sit in the avatar boxes, not anywhere in the picker text
    // (the picker lists Archer before Hero).
    expect(Array.from(initial.querySelectorAll('div.h-8.w-8')).map(el => el.textContent)).toEqual(['A', 'H'])
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={onClose} onSaved={vi.fn()} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('traps focus inside the dialog', () => {
    render(<ActivePlayerModal channelId="c1" members={members} currentActiveIds={[]} onClose={vi.fn()} onSaved={vi.fn()} />)
    // Initial focus moves into the dialog (close button is first focusable)
    // and Tab wraps back to it from the last focusable element.
    expect(screen.getByLabelText('Close active player')).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(screen.getByLabelText('Close active player')).toHaveFocus()
  })
})