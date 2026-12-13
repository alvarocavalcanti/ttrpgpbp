import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { MessageComposer } from './MessageComposer'
import { useImageUpload } from '../../hooks/useImageUpload'
import { resetInputModality, trackInputModality } from '../../lib/inputModality'

const { mockUploadImage, mockAddToast } = vi.hoisted(() => ({
  mockUploadImage: vi.fn(),
  mockAddToast: vi.fn(),
}))

vi.mock('../../hooks/useImageUpload', () => ({
  useImageUpload: vi.fn(() => ({
    uploadEnabled: true,
    settingsLoading: false,
    uploading: false,
    uploadImage: mockUploadImage,
  })),
}))

// The composer confirms uploads with a toast; stub the context so the suite
// can assert on it without wrapping every render in ToastProvider.
vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}))

// The dice roller pins favorites per user (useDiceFavorites); the composer
// tests render outside an AuthProvider, so the hook gets a stubbed user and
// the MSW default handlers serve empty favorites.
vi.mock('../auth/useAuth', () => ({
  useAuth: vi.fn(() => ({ user: { id: 'u1' } })),
}))

// Let a pending focus/caret animation frame run before asserting.
const settleFrame = () =>
  act(async () => { await new Promise<null>(resolve => requestAnimationFrame(() => resolve(null))) })

// The input tracker is a module singleton that outlives components, so every
// test starts from "nothing typed yet".
beforeEach(() => {
  trackInputModality()
  resetInputModality()
})

describe('MessageComposer', () => {
  const members: any[] = [
    { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } }
  ]

  beforeEach(() => {
    mockUploadImage.mockReset()
    mockUploadImage.mockResolvedValue('https://supabase/images/c1/message/u.jpg')
    mockAddToast.mockReset()
    localStorage.clear()
    vi.mocked(useImageUpload).mockClear()
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: true,
      settingsLoading: false,
      uploading: false,
      uploadImage: mockUploadImage,
    })
  })

  afterEach(() => {
    // Restore the default non-matching viewport so the composer renders inline.
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any
  })

  const setMobileViewport = () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any
  }

  it('restores draft from localStorage on mount and isolates by channel', () => {
    localStorage.setItem('composer_draft_c1', 'draft for c1')
    localStorage.setItem('composer_draft_c2', 'draft for c2')

    const { unmount } = render(
      <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    expect(textarea).toHaveValue('draft for c1')

    unmount()
    render(
      <MessageComposer channelId="c2" isGM={false} members={[]} onSendMessage={vi.fn()} />
    )
    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('draft for c2')
  })

  it('saves draft to localStorage on change and clears on success', async () => {
    const mockOnSendMessage = vi.fn().mockResolvedValue(undefined)
    const { getByRole } = render(
      <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={mockOnSendMessage} />
    )
    
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'new draft' } })
    
    expect(localStorage.getItem('composer_draft_c1')).toBe('new draft')
    
    const submitBtn = getByRole('button', { name: /Send/i })
    fireEvent.click(submitBtn)
    
    await waitFor(() => {
      expect(mockOnSendMessage).toHaveBeenCalled()
      expect(localStorage.getItem('composer_draft_c1')).toBeNull()
      expect(textarea).toHaveValue('')
    })
  })

  it('retains draft on failure', async () => {
    const mockOnSendMessage = vi.fn().mockRejectedValue(new Error('Network error'))
    const { getByRole } = render(
      <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={mockOnSendMessage} />
    )
    
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'failed message' } })
    
    const submitBtn = getByRole('button', { name: /Send/i })
    fireEvent.click(submitBtn)
    
    await waitFor(() => {
      expect(mockOnSendMessage).toHaveBeenCalled()
      expect(localStorage.getItem('composer_draft_c1')).toBe('failed message')
      expect(textarea).toHaveValue('failed message')
    })
  })

  it('does not persist the old channel draft under the new channel key when switching', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
    localStorage.setItem('composer_draft_c2', 'precious c2 draft')
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'typed in c1' } })
    expect(localStorage.getItem('composer_draft_c1')).toBe('typed in c1')

    rerender(<MessageComposer channelId="c2" isGM={false} members={[]} onSendMessage={vi.fn()} />)

    // #404: the transitional save pass (old channel's text + new channel's
    // key) must never happen — a switch that unmounts before the restore
    // render lands would keep the clobbered draft.
    expect(setItemSpy).not.toHaveBeenCalledWith('composer_draft_c2', 'typed in c1')
    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('precious c2 draft')
    expect(localStorage.getItem('composer_draft_c2')).toBe('precious c2 draft')
    setItemSpy.mockRestore()
  })

  it('restores the destination draft and keeps the old channel draft on a switch', () => {
    localStorage.setItem('composer_draft_c2', 'c2 saved')
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'c1 text' } })

    rerender(<MessageComposer channelId="c2" isGM={false} members={[]} onSendMessage={vi.fn()} />)

    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('c2 saved')
    expect(localStorage.getItem('composer_draft_c1')).toBe('c1 text')
    expect(localStorage.getItem('composer_draft_c2')).toBe('c2 saved')
  })

  it('submits regular message', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Hello',
        type: 'regular',
        whisper_to: undefined
      })
    })
  })

  it('caps composed messages at 4000 characters', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveAttribute('maxLength', '4000')
  })

  it('allows GM to send scene', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)
    
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'A dark cave.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'A dark cave.',
        type: 'scene',
        whisper_to: undefined,
        active_player_ids: undefined,
        // #806: scenes emphasize their closing paragraph unless turned off.
        emphasize_last_paragraph: true
      })
    })
  })

  it('lets the GM turn off the scene ending emphasis', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    const toggle = screen.getByLabelText('Emphasize ending')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'The hall goes quiet.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith(expect.objectContaining({
        type: 'scene',
        emphasize_last_paragraph: false,
      }))
    })
  })

  it('only offers the ending-emphasis control while writing a scene as the GM', () => {
    const { rerender } = render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    // Non-GM never sees Scene, so never sees its emphasis control.
    expect(screen.queryByLabelText('Emphasize ending')).toBeNull()

    rerender(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    // GM, but not in Scene mode yet.
    expect(screen.queryByLabelText('Emphasize ending')).toBeNull()

    fireEvent.click(screen.getByLabelText('Scene Description'))
    expect(screen.getByLabelText('Emphasize ending')).toHaveAttribute('aria-pressed', 'true')

    // Leaving Scene mode drops the control and forgets the choice.
    fireEvent.click(screen.getByLabelText('Scene Description'))
    expect(screen.queryByLabelText('Emphasize ending')).toBeNull()
  })

  it('resets the ending emphasis to on after a scene is sent', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.click(screen.getByLabelText('Emphasize ending'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Plain scene.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(mockOnSend).toHaveBeenCalled())
    fireEvent.click(screen.getByLabelText('Scene Description'))
    expect(screen.getByLabelText('Emphasize ending')).toHaveAttribute('aria-pressed', 'true')
  })

  it('flags a scene with no ending emphasis in the collapsed indicator bar', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.click(screen.getByLabelText('Emphasize ending'))
    fireEvent.click(screen.getByLabelText('Toggle options'))

    expect(screen.getByLabelText('Edit Scene · no ending emphasis')).toBeInTheDocument()
  })

  it('caps NPC names at 40 characters', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    expect(screen.getByLabelText('NPC Name')).toHaveAttribute('maxLength', '40')
  })

  it('allows sending whispers', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Hero/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'psst' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'psst',
        type: 'regular',
        whisper_to: 'u1',
        active_player_ids: undefined
      })
    })
  })

  it('handles send error', async () => {
    const mockOnSend = vi.fn().mockRejectedValue(new Error('Send failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    // Wait for the async submit handler to catch the error
    await screen.findByRole('button', { name: 'Send' }) // Re-enables after finally block
    expect(console.error).toHaveBeenCalled()
    expect(screen.getByText('Failed to send message. Please try again.')).toBeInTheDocument()
  })

  it('sends message via cmd+enter', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Cmd Enter' } })
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true })
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Cmd Enter',
        type: 'regular',
        whisper_to: undefined
      })
    })
  })

  it('does not send empty message', () => {
    const mockOnSend = vi.fn()
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    expect(mockOnSend).not.toHaveBeenCalled()
  })

  it('does not transform raw image URLs to markdown', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Check this: https://example.com/image.png' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Check this: https://example.com/image.png',
        type: 'regular',
        whisper_to: undefined,
        active_player_ids: undefined
      })
    })
  })

  it('hides the load image urls toggle from the GM options', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByLabelText('Load Image URLs')).not.toBeInTheDocument()
  })

  it('sends reply_to and clears reply on cancel', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    const mockOnCancelReply = vi.fn()
    const replyTo = { id: 'm1', content: 'original message', senderName: 'Hero' }
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} replyTo={replyTo} onCancelReply={mockOnCancelReply} />)
    
    expect(screen.getByText(/Replying to Hero/)).toBeInTheDocument()
    
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'my reply' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'my reply',
        type: 'regular',
        whisper_to: undefined,
        reply_to: 'm1'
      })
    })
    expect(mockOnCancelReply).toHaveBeenCalled()
  })

  it('cancels reply via the cancel button', () => {
    const mockOnCancelReply = vi.fn()
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} replyTo={{ id: 'm1', content: 'x', senderName: 'Hero' }} onCancelReply={mockOnCancelReply} />)
    // Literal 44px floor (UX audit): dismissing a reply on a phone.
    expect(screen.getByLabelText('Cancel reply')).toHaveClass('min-h-11', 'min-w-11')
    fireEvent.click(screen.getByLabelText('Cancel reply'))
    expect(mockOnCancelReply).toHaveBeenCalled()
  })

  it('linkifies mentions into chips', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @Hero!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    
    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Hi [@Hero](user:u1)!',
        type: 'regular',
        whisper_to: undefined
      })
    })
  })

  // #743: the mention list shows the channel portrait, then the account
  // picture, then the character initial.
  it('shows the channel portrait in the mention list', () => {
    const withPortrait: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', character_avatar_url: 'https://example.com/portrait.png', profile: { display_name: 'P1', avatar_url: 'https://example.com/account.png' } },
    ]
    const { container } = render(<MessageComposer isGM={false} members={withPortrait} onSendMessage={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @H', selectionStart: 5 } })
    expect(container.querySelector('img[src="https://example.com/portrait.png"]')).not.toBeNull()
    expect(container.querySelector('img[src="https://example.com/account.png"]')).toBeNull()
  })

  it('falls back to the account picture in the mention list', () => {
    const withAccount: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1', avatar_url: 'https://example.com/account.png' } },
    ]
    const { container } = render(<MessageComposer isGM={false} members={withAccount} onSendMessage={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @H', selectionStart: 5 } })
    expect(container.querySelector('img[src="https://example.com/account.png"]')).not.toBeNull()
  })

  it('falls back to the character initial in the mention list', () => {
    const { container } = render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @H', selectionStart: 5 } })
    expect(container.querySelector('img')).toBeNull()
    // The initial sits in the avatar box, not anywhere in the option text.
    expect(container.querySelector('span.h-5.w-5')?.textContent).toBe('H')
  })

  it('shows mention autocomplete and inserts selected mention', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)
    
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @He', selectionStart: 5 } })
    
    expect(screen.getByText('Hero')).toBeInTheDocument()
    
    fireEvent.mouseDown(screen.getByRole('option', { name: /Hero/ }))
    
    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toContain('@Hero ')
    })
  })

  it('highlights the first mention option by default', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @H', selectionStart: 5 } })

    expect(screen.getByRole('option', { name: /Hero/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('moves the highlight with arrow keys and inserts the highlighted option on Enter', async () => {
    const multiMembers: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'Archer', profile: { display_name: 'P2' } },
    ]
    render(<MessageComposer isGM={false} members={multiMembers} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    fireEvent.keyDown(textarea, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: /Hero/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /Archer/ })).toHaveAttribute('aria-selected', 'false')

    fireEvent.keyDown(textarea, { key: 'Enter' })
    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toBe('Hi @Hero ')
    })
  })

  it('closes the mention list on Escape without inserting anything', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    expect(screen.getByRole('listbox', { name: 'Mention options' })).toBeInTheDocument()

    fireEvent.keyDown(textarea, { key: 'Escape' })

    expect(screen.queryByRole('option', { name: /Hero/ })).not.toBeInTheDocument()
    // The draft text is untouched — Escape cancels, it never inserts a mention.
    expect((textarea as HTMLTextAreaElement).value).toBe('Hi @')
  })

  it('wraps the highlight around with ArrowUp', () => {
    const multiMembers: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'Archer', profile: { display_name: 'P2' } },
    ]
    render(<MessageComposer isGM={false} members={multiMembers} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    fireEvent.keyDown(textarea, { key: 'ArrowUp' })
    expect(screen.getByRole('option', { name: /Hero/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('exposes a closed combobox: no expanded state or popup references when mentions are hidden', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    expect(textarea).toHaveAttribute('role', 'combobox')
    expect(textarea).toHaveAttribute('aria-expanded', 'false')
    expect(textarea).not.toHaveAttribute('aria-controls')
    expect(textarea).not.toHaveAttribute('aria-activedescendant')
  })

  it('links the open mention listbox to the combobox via aria-controls and aria-activedescendant', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @He', selectionStart: 5 } })

    expect(textarea).toHaveAttribute('aria-expanded', 'true')
    expect(textarea).toHaveAttribute('aria-autocomplete', 'list')
    const listbox = screen.getByRole('listbox', { name: 'Mention options' })
    expect(textarea.getAttribute('aria-controls')).toBe(listbox.id)
    const highlighted = screen.getByRole('option', { name: /Hero/ })
    expect(highlighted).toHaveAttribute('aria-selected', 'true')
    expect(textarea.getAttribute('aria-activedescendant')).toBe(highlighted.id)
  })

  it('moves aria-activedescendant to the next option on ArrowDown', () => {
    const multiMembers: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'Archer', profile: { display_name: 'P2' } },
    ]
    render(<MessageComposer isGM={false} members={multiMembers} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    expect(textarea.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: /Archer/ }).id)

    fireEvent.keyDown(textarea, { key: 'ArrowDown' })
    const hero = screen.getByRole('option', { name: /Hero/ })
    expect(textarea.getAttribute('aria-activedescendant')).toBe(hero.id)
    expect(hero).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /Archer/ })).toHaveAttribute('aria-selected', 'false')
  })

  it('drops the combobox popup attributes when the mention list closes', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })
    expect(screen.getByRole('listbox', { name: 'Mention options' })).toBeInTheDocument()

    fireEvent.keyDown(textarea, { key: 'Escape' })

    expect(textarea).toHaveAttribute('aria-expanded', 'false')
    expect(textarea).not.toHaveAttribute('aria-controls')
    expect(textarea).not.toHaveAttribute('aria-activedescendant')
  })

  it('navigates @all as the first option for the GM', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    expect(screen.getByRole('option', { name: /All players/ })).toHaveAttribute('aria-selected', 'true')

    fireEvent.keyDown(textarea, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: /Hero/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('lists mention options alphabetically with @all first', () => {
    const unorderedMembers: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Zara', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'arden', profile: { display_name: 'P2' } },
      { id: 'm3', user_id: 'u3', character_name: 'Bobby', profile: { display_name: 'P3' } },
    ]
    render(<MessageComposer isGM={true} members={unorderedMembers} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @', selectionStart: 5 } })

    const options = screen.getAllByRole('option').map(o => o.textContent)
    expect(options[0]).toMatch(/@all/)
    expect(options.slice(1)).toEqual([
      expect.stringMatching(/arden/),
      expect.stringMatching(/Bobby/),
      expect.stringMatching(/Zara/),
    ])
  })

  it('linkifies @all to every member for the GM', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Everyone @all!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Everyone [@all](user:all)!',
        type: 'regular',
        whisper_to: undefined,
        active_player_ids: undefined
      })
    })
  })

  it('does not linkify @all for non-GM players', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Everyone @all!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Everyone @all!',
        type: 'regular',
        whisper_to: undefined
      })
    })
  })

  it('shows the @all autocomplete option for the GM and inserts it', async () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi @a', selectionStart: 5 } })

    expect(screen.getByRole('option', { name: /All players/ })).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('option', { name: /All players/ }))

    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toBe('Hi @all ')
    })
  })

  it('hides the @all autocomplete option for non-GM players', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hi @a', selectionStart: 5 } })

    expect(screen.queryByRole('option', { name: /All players/ })).not.toBeInTheDocument()
  })

  it('hides NPC mode and scene description from players', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByLabelText('NPC Mode')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Scene Description')).not.toBeInTheDocument()
  })

  it('sizes the NPC portrait controls to 44px touch targets (issue #561)', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))

    for (const name of ['Randomize NPC portrait', 'Choose NPC portrait']) {
      const button = screen.getByLabelText(name)
      expect(button.className).toContain('h-11')
      expect(button.className).toContain('w-11')
      expect(button.className).toContain('shrink-0')
    }
    // The upload control is a <label> wrapping a visually hidden input; the
    // 44px box lives on the label, queried by its title.
    const uploadLabel = screen.getByTitle('Upload portrait')
    expect(uploadLabel.className).toContain('h-11')
    expect(uploadLabel.className).toContain('w-11')
    expect(uploadLabel.className).toContain('shrink-0')
    // At narrow widths the row wraps instead of squeezing the controls below
    // 44px (PR #572 review).
    expect(uploadLabel.parentElement?.className).toContain('flex-wrap')
  })

  it('keeps the NPC portrait upload keyboard-operable (issue #561 review)', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))

    const input = screen.getByLabelText('Upload NPC portrait')
    expect(input).not.toHaveClass('hidden')
    input.focus()
    expect(input).toHaveFocus()
    // Focus must be visible: the label carries a focus-within ring.
    expect(screen.getByTitle('Upload portrait').className).toContain('focus-within:ring-2')
  })

  it('sends an NPC message with a generated portrait', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('NPC Name'), { target: { value: 'Goblin King' } })

    const preview = container.querySelector('img[class*="dark:invert"]')
    expect(preview).not.toBeNull()
    expect(preview?.getAttribute('src')).toMatch(/^https:\/\/api\.iconify\.design\/game-icons\//)

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Trespassers!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'Trespassers!',
        type: 'npc',
        whisper_to: undefined,
        active_player_ids: undefined,
        npc_name: 'Goblin King',
        npc_avatar_url: expect.stringMatching(/^https:\/\/api\.iconify\.design\/game-icons\/.+\.svg$/)
      })
    })
  })

  it('reuses the existing NPC avatar when the name matches the roster', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    const { container } = render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('NPC Name'), { target: { value: 'goblin king' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith(expect.objectContaining({
        type: 'npc',
        npc_name: 'goblin king',
        npc_avatar_url: 'https://example.com/king.png'
      }))
    })
    expect(container.querySelector('img[class*="dark:invert"]')).toBeNull()
  })

  it('omits npc_avatar_url when the matched roster NPC has no avatar', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Faceless', avatar_url: null, created_at: '' }] as any
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('NPC Name'), { target: { value: 'Faceless' } })
    // Pick from the roster dropdown: this sets npcAvatarUrl to the roster's
    // null avatar_url, so resolvedNpcAvatar stays null and the payload omits it.
    fireEvent.mouseDown(screen.getByRole('option', { name: /Faceless/i }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith(expect.objectContaining({
        type: 'npc',
        npc_name: 'Faceless',
        npc_avatar_url: undefined
      }))
    })
  })

  it('dismisses the NPC roster dropdown after selecting an NPC (#633)', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('option', { name: 'Goblin King' }))
    expect(input).toHaveValue('Goblin King')
    expect(screen.queryByRole('option', { name: 'Goblin King' })).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox', { name: 'NPC suggestions' })).not.toBeInTheDocument()
  })

  it('reopens the NPC roster dropdown when the name is edited after a selection', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Goblin King' }))
    expect(screen.queryByRole('option', { name: 'Goblin King' })).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'Goblin Kin' } })
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()
  })

  it('dismisses the NPC roster dropdown on outside click and reopens on refocus', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()

    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('option', { name: 'Goblin King' })).not.toBeInTheDocument()

    fireEvent.focus(input)
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()
  })

  it('dismisses the NPC roster dropdown on Escape', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()

    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('option', { name: 'Goblin King' })).not.toBeInTheDocument()
    // Nothing was inserted and the draft is untouched.
    expect(input).toHaveValue('gob')
  })

  it('exposes the NPC roster as a combobox with a labelled listbox and options', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByRole('combobox', { name: 'NPC Name' })
    expect(input).toHaveAttribute('aria-expanded', 'false')

    fireEvent.change(input, { target: { value: 'gob' } })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('listbox', { name: 'NPC suggestions' })).toBeInTheDocument()
    const option = screen.getByRole('option', { name: 'Goblin King' })
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(input.getAttribute('aria-activedescendant')).toBe(option.getAttribute('id'))

    fireEvent.mouseDown(option)
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox', { name: 'NPC suggestions' })).not.toBeInTheDocument()
  })

  it('selects the highlighted NPC roster option with ArrowDown + Enter', () => {
    const mockOnSend = vi.fn()
    const npcs = [
      { id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' },
      { id: 'n2', channel_id: 'c1', name: 'Goblin Cook', avatar_url: 'https://example.com/cook.png', created_at: '' },
    ]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[1]).toHaveAttribute('aria-selected', 'true')

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input).toHaveValue('Goblin Cook')
    expect(screen.queryByRole('listbox', { name: 'NPC suggestions' })).not.toBeInTheDocument()
    // Enter picked the option instead of submitting the form.
    expect(mockOnSend).not.toHaveBeenCalled()
  })

  it('leaves Shift+Tab alone so reverse focus navigation keeps working', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })

    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })
    // Nothing selected, draft untouched, list still open.
    expect(input).toHaveValue('gob')
    expect(screen.getByRole('option', { name: 'Goblin King' })).toBeInTheDocument()
  })

  it('selects an NPC roster option via click-only activation', () => {
    const npcs = [{ id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://example.com/king.png', created_at: '' }]
    render(<MessageComposer isGM={true} members={members} npcs={npcs} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    const input = screen.getByLabelText('NPC Name')
    fireEvent.change(input, { target: { value: 'gob' } })

    // No mousedown: keyboard Enter/Space on the focused option and
    // screen-reader clicks only send click.
    fireEvent.click(screen.getByRole('option', { name: 'Goblin King' }))
    expect(input).toHaveValue('Goblin King')
    expect(screen.queryByRole('option', { name: 'Goblin King' })).not.toBeInTheDocument()
  })

  it('blocks NPC send without a name', async () => {
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={true} members={members} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(screen.getByText('Enter an NPC name to speak as.')).toBeInTheDocument()
      expect(mockOnSend).not.toHaveBeenCalled()
    })
  })

  it('NPC and Scene modes are mutually exclusive', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))

    fireEvent.click(screen.getByLabelText('NPC Mode'))
    expect(screen.getByLabelText('NPC Mode')).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByLabelText('Scene Description'))
    expect(screen.getByLabelText('Scene Description')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('NPC Mode')).toHaveAttribute('aria-pressed', 'false')
  })

  it('calls onXCard when X-Card button clicked in the expanded options', () => {
    const mockOnXCard = vi.fn()
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} onXCard={mockOnXCard} />)
    expect(screen.queryByLabelText('X-Card')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('X-Card'))
    expect(mockOnXCard).toHaveBeenCalled()
  })

  it('hides X-Card button when onXCard not provided', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByLabelText('X-Card')).not.toBeInTheDocument()
  })

  it('hides the upload button from players', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByLabelText('Upload Image')).not.toBeInTheDocument()
  })

  it('renders all composer chips with uniform dimensions', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} onXCard={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))

    const chips = [
      screen.getByLabelText('X-Card'),
      screen.getByLabelText('Upload Image').closest('label'),
      screen.getByLabelText('Scene Description'),
      screen.getByLabelText('NPC Mode'),
    ]

    for (const chip of chips) {
      expect(chip).not.toBeNull()
      expect(chip).toHaveClass('px-2', 'py-1', 'text-xs', 'font-medium', 'rounded-lg', 'border', 'min-h-11')
    }
  })

  it('lays the composer options out in one wrapping row', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} onXCard={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))

    const row = screen.getByTestId('composer-options-row')
    expect(row).toHaveClass('flex-wrap')

    expect(within(row).getByLabelText('X-Card')).toBeInTheDocument()
    expect(within(row).getByLabelText('Upload Image').closest('label')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Scene Description' })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'NPC Mode' })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: /Whisper/ })).toBeInTheDocument()
  })

  it('uploads an image and inserts the markdown at the cursor', async () => {
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn().mockResolvedValue(undefined)} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Hi ' } })
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    await waitFor(() => {
      expect(mockUploadImage).toHaveBeenCalledWith(expect.any(File), 'message', 1200)
      expect(textarea).toHaveValue('Hi ![](https://supabase/images/c1/message/u.jpg)\n')
    })
  })

  it('lets the GM upload an image in a room', async () => {
    render(<MessageComposer channelId="c1" subChannelId="room-b" roomName="OOC" isGM={true} members={members} onSendMessage={vi.fn().mockResolvedValue(undefined)} />)

    expect(vi.mocked(useImageUpload)).toHaveBeenCalledWith('c1', 'room-b')

    fireEvent.click(screen.getByLabelText('Toggle options'))
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Map: ' } })
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    await waitFor(() => {
      expect(mockUploadImage).toHaveBeenCalledWith(expect.any(File), 'message', 1200)
      expect(textarea).toHaveValue('Map: ![](https://supabase/images/c1/message/u.jpg)\n')
    })
  })

  it('accepts a dropped image in a room', async () => {
    render(<MessageComposer channelId="c1" subChannelId="room-b" roomName="OOC" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.drop(screen.getByTestId('composer-dropzone'), {
      dataTransfer: {
        files: [new File(['data'], 'map.png', { type: 'image/png' })],
      },
    })

    await waitFor(() => {
      expect(textarea).toHaveValue('![](https://supabase/images/c1/message/u.jpg)\n')
    })
  })

  it('shows a spinner and an Uploading label while the upload is in flight (#639)', () => {
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: true,
      settingsLoading: false,
      uploading: true,
      uploadImage: mockUploadImage,
    })
    const { container } = render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))

    expect(screen.getByText('Uploading...')).toBeInTheDocument()
    // The status text is a live region so screen readers announce the change.
    expect(screen.getByRole('status')).toHaveTextContent('Uploading...')
    expect(container.querySelector('.animate-spin')).not.toBeNull()
  })

  it('shows a confirmation toast after a message image upload (#639)', async () => {
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn().mockResolvedValue(undefined)} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    await waitFor(() => {
      expect(mockAddToast).toHaveBeenCalledWith('Image uploaded', 'success')
    })
  })

  it('does not toast when the image upload fails (#639)', async () => {
    mockUploadImage.mockRejectedValue(new Error('Image uploads are disabled by the server admin'))
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    expect(await screen.findByText('Image uploads are disabled by the server admin')).toBeInTheDocument()
    expect(mockAddToast).not.toHaveBeenCalled()
  })

  it('shows the upload error when the image upload fails', async () => {
    mockUploadImage.mockRejectedValue(new Error('Image uploads are disabled by the server admin'))
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    expect(await screen.findByText('Image uploads are disabled by the server admin')).toBeInTheDocument()
  })

  it('dismisses the upload error banner via its close button', async () => {
    mockUploadImage.mockRejectedValue(new Error('Image upload failed. Please try again.'))
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    expect(await screen.findByText('Image upload failed. Please try again.')).toBeInTheDocument()
    const dismiss = screen.getByLabelText('Dismiss upload error')
    expect(dismiss.className).toContain('h-11')
    expect(dismiss.className).toContain('w-11')
    fireEvent.click(dismiss)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('dismisses a drag-and-drop batch upload error', async () => {
    mockUploadImage.mockRejectedValueOnce(new Error('storage down'))
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.drop(screen.getByTestId('composer-dropzone'), {
      dataTransfer: {
        files: [new File(['a'], 'one.png', { type: 'image/png' })],
      },
    })

    expect(await screen.findByText('Failed to upload image.')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Dismiss upload error'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('disables the upload button while uploads are disabled by the admin', () => {
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: false,
      settingsLoading: false,
      uploading: false,
      uploadImage: mockUploadImage,
    })
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByLabelText('Upload Image')).toBeDisabled()
  })

  it('drops multiple images and inserts one markdown line per file at the cursor', async () => {
    mockUploadImage.mockResolvedValueOnce('img1.jpg').mockResolvedValueOnce('img2.jpg')
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'See ' } })
    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [
          new File(['a'], 'one.png', { type: 'image/png' }),
          new File(['b'], 'two.png', { type: 'image/png' }),
        ],
      },
    })

    await waitFor(() => {
      expect(mockUploadImage).toHaveBeenCalledTimes(2)
      expect(mockUploadImage).toHaveBeenCalledWith(expect.any(File), 'message', 1200)
      expect(textarea).toHaveValue('See ![](img1.jpg)\n![](img2.jpg)\n')
    })
  })

  it('rejects non-image files with an inline error and still inserts the image files', async () => {
    mockUploadImage.mockResolvedValueOnce('img1.jpg')
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [
          new File(['x'], 'notes.txt', { type: 'text/plain' }),
          new File(['a'], 'one.png', { type: 'image/png' }),
        ],
      },
    })

    await waitFor(() => {
      expect(mockUploadImage).toHaveBeenCalledTimes(1)
      expect(textarea).toHaveValue('![](img1.jpg)\n')
      expect(screen.getByRole('alert')).toHaveTextContent('Please choose an image file.')
    })
  })

  it('keeps successful insertions and reports failed uploads in a batch', async () => {
    mockUploadImage.mockRejectedValueOnce(new Error('storage down')).mockResolvedValueOnce('ok.jpg')
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const textarea = screen.getByRole('combobox', { name: 'Message' })
    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [
          new File(['a'], 'one.png', { type: 'image/png' }),
          new File(['b'], 'two.png', { type: 'image/png' }),
        ],
      },
    })

    await waitFor(() => {
      expect(textarea).toHaveValue('![](ok.jpg)\n')
      expect(screen.getByRole('alert')).toHaveTextContent('Failed to upload image.')
    })
  })

  it('reports both failed uploads and rejected files in one batch', async () => {
    mockUploadImage.mockRejectedValueOnce(new Error('storage down'))
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [
          new File(['a'], 'one.png', { type: 'image/png' }),
          new File(['x'], 'notes.txt', { type: 'text/plain' }),
        ],
      },
    })

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Failed to upload image. Please choose an image file.')
    )
  })

  it('refuses an insertion that would exceed the message length limit', async () => {
    const ref = { current: null as any }
    render(
      <MessageComposer ref={ref} channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    const nearMax = 'x'.repeat(3999)
    fireEvent.change(textarea, { target: { value: nearMax } })

    ref.current.insertImages(['c1/message/a.jpg'])

    expect(await screen.findByText('Message is too long (max 4000 characters).')).toBeInTheDocument()
    expect(textarea).toHaveValue(nearMax)
  })

  it('shows the drag highlight and clears it on drop', () => {
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const dropzone = screen.getByTestId('composer-dropzone')
    expect(dropzone).toHaveAttribute('data-dragging', 'false')
    fireEvent.dragEnter(dropzone, { dataTransfer: {} })
    expect(dropzone).toHaveAttribute('data-dragging', 'true')
    fireEvent.drop(dropzone, { dataTransfer: { files: [] } })
    expect(dropzone).toHaveAttribute('data-dragging', 'false')
  })

  it('ignores drops for non-GM composers', () => {
    render(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={vi.fn()} />)

    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.dragEnter(dropzone, { dataTransfer: {} })
    expect(dropzone).toHaveAttribute('data-dragging', 'false')
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [new File(['a'], 'one.png', { type: 'image/png' })] },
    })
    expect(mockUploadImage).not.toHaveBeenCalled()
  })

  it('ignores drops when uploads are disabled by the admin', () => {
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: false,
      settingsLoading: false,
      uploading: false,
      uploadImage: mockUploadImage,
    })
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)

    const dropzone = screen.getByTestId('composer-dropzone')
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [new File(['a'], 'one.png', { type: 'image/png' })] },
    })
    expect(mockUploadImage).not.toHaveBeenCalled()
  })

  it('inserts images from the Channel Media panel through the imperative handle', async () => {
    const ref = { current: null as any }
    render(
      <MessageComposer
        ref={ref}
        channelId="c1"
        isGM={true}
        members={members}
        onSendMessage={vi.fn()}
      />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'Go ' } })

    ref.current.insertImages(['c1/message/a.jpg', 'c1/message/b.jpg'])

    await waitFor(() => expect(textarea).toHaveValue('Go ![](c1/message/a.jpg)\n![](c1/message/b.jpg)\n'))
  })

  it('uploads an NPC portrait image and previews it', async () => {
    mockUploadImage.mockResolvedValue('https://supabase/images/c1/npc/u.jpg')
    render(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn().mockResolvedValue(undefined)} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('Upload NPC portrait'), {
      target: { files: [new File(['data'], 'king.png', { type: 'image/png' })] },
    })

    await waitFor(() => {
      expect(mockUploadImage).toHaveBeenCalledWith(expect.any(File), 'npc')
    })
    expect(await screen.findByAltText('NPC portrait preview')).toHaveAttribute('src', 'https://supabase/images/c1/npc/u.jpg')
  })

  it('applies dark-mode backgrounds to the composer inputs', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))

    const messageInput = screen.getByRole('combobox', { name: 'Message' })
    expect(screen.getByTestId('composer-shell')).toHaveClass('dark:bg-gray-800')
    expect(messageInput).toHaveClass('text-gray-900')
    expect(messageInput).toHaveClass('dark:text-gray-100')
    expect(screen.getByRole('button', { name: /Whisper/ })).toHaveClass('dark:bg-surface-800')

    fireEvent.click(screen.getByLabelText('NPC Mode'))
    expect(screen.getByTestId('composer-shell')).toHaveClass('dark:bg-parchment-dark')
  })

  it('keeps the typed message text visible on dark backgrounds', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.click(screen.getByLabelText('NPC Name'))
    fireEvent.change(screen.getByLabelText('NPC Name'), { target: { value: 'Goblin King' } })

    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveClass('dark:text-gray-100')
    expect(screen.getByLabelText('NPC Name')).toHaveClass('text-gray-900')
    expect(screen.getByLabelText('NPC Name')).toHaveClass('dark:text-gray-100')
  })

  it('renders options inline (not in a sheet) on desktop', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Scene Description')).toBeInTheDocument()
  })

  it('renders options in a bottom sheet on mobile', () => {
    setMobileViewport()
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByRole('dialog', { name: 'Options' })).toBeInTheDocument()
  })

  it('shows text labels on option chips on mobile (no icon-only controls)', () => {
    setMobileViewport()
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} onXCard={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByRole('button', { name: 'Scene Description' })).toHaveTextContent('Scene')
    expect(screen.getByRole('button', { name: 'NPC Mode' })).toHaveTextContent('NPC')
    expect(screen.getByText('X Card')).toBeInTheDocument()
  })

  it('opens whisper as a dialog popup on mobile', () => {
    setMobileViewport()
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    expect(screen.getByRole('dialog', { name: 'Whisper' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: /Hero/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    // #404: the composer's Active Player menu is gone — the sidebar modal is
    // the single authority for active players (multi-select).
    expect(screen.queryByRole('dialog', { name: 'Active Player' })).not.toBeInTheDocument()
  })

  it('selects a whisper target via the menu on mobile', async () => {
    setMobileViewport()
    const mockOnSend = vi.fn().mockResolvedValue(undefined)
    render(<MessageComposer isGM={false} members={members} onSendMessage={mockOnSend} />)

    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Hero/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'psst' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(mockOnSend).toHaveBeenCalledWith({
        content: 'psst',
        type: 'regular',
        whisper_to: 'u1',
        active_player_ids: undefined
      })
    })
  })

  it('does not render an Active Player menu in the composer', () => {
    // #404: the single-select menu silently overwrote ensemble turns; the
    // sidebar's Active Player modal (multi-select) is the only control.
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.queryByRole('button', { name: /Active Player/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitemradio', { name: /Hero/ })).not.toBeInTheDocument()
  })

  it('closes the bottom sheet on Escape', () => {
    setMobileViewport()
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByRole('dialog', { name: 'Options' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders no indicator chips when no options are active', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    expect(screen.queryByLabelText(/^Edit /)).not.toBeInTheDocument()
  })

  it('shows an indicator chip for an active scene when the panel is closed', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByLabelText('Edit Scene')).toBeInTheDocument()
    expect(screen.queryByLabelText('Edit NPC')).not.toBeInTheDocument()
  })

  it('clicking an indicator chip reopens the options panel', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Edit Scene'))
    expect(screen.getByLabelText('Scene Description')).toBeInTheDocument()
  })

  it('shows a whisper indicator chip with the member name', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Hero/ }))
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByLabelText('Edit Whisper: Hero')).toBeInTheDocument()
    // #404: no Active Player chip — the sidebar modal owns that state.
    expect(screen.queryByLabelText('Edit Active: Hero')).not.toBeInTheDocument()
  })

  describe('sidebar whisper shortcut (#632)', () => {
    it('queues the recipient, focuses the box and sends a whisper', async () => {
      const ref = { current: null as any }
      const mockOnSend = vi.fn().mockResolvedValue(undefined)
      render(<MessageComposer ref={ref} isGM={false} members={members} onSendMessage={mockOnSend} />)

      act(() => { ref.current.startWhisper('u1') })

      const textarea = screen.getByRole('combobox', { name: 'Message' })
      expect(textarea).toHaveFocus()
      expect(screen.getByLabelText('Edit Whisper: Hero')).toBeInTheDocument()      // No picker is opened by the shortcut.
      expect(screen.queryByRole('dialog', { name: 'Whisper' })).not.toBeInTheDocument()

      fireEvent.change(textarea, { target: { value: 'psst' } })
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))

      await waitFor(() => {
        expect(mockOnSend).toHaveBeenCalledWith({
          content: 'psst',
          type: 'regular',
          whisper_to: 'u1',
          active_player_ids: undefined
        })
      })
    })

    it('clears a queued scene mode so the whisper is visible in the controls', async () => {
      const ref = { current: null as any }
      render(<MessageComposer ref={ref} isGM={true} members={members} onSendMessage={vi.fn()} />)

      fireEvent.click(screen.getByLabelText('Toggle options'))
      fireEvent.click(screen.getByLabelText('Scene Description'))
      fireEvent.click(screen.getByLabelText('Toggle options'))
      act(() => { ref.current.startWhisper('u1') })

      expect(screen.getByLabelText('Edit Whisper: Hero')).toBeInTheDocument()
      expect(screen.queryByLabelText('Edit Scene')).not.toBeInTheDocument()
    })

    it('does nothing when the room turns whispers off', async () => {
      const ref = { current: null as any }
      const mockOnSend = vi.fn().mockResolvedValue(undefined)
      render(
        <MessageComposer
          ref={ref}
          isGM={false}
          members={members}
          capabilities={{ allow_dice: true, allow_scenes: true, allow_npc: true, allow_whispers: false }}
          onSendMessage={mockOnSend}
        />
      )

      ref.current.startWhisper('u1')
      expect(screen.queryByLabelText('Edit Whisper: Hero')).not.toBeInTheDocument()

      fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'hello' } })
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))

      await waitFor(() => {
        expect(mockOnSend).toHaveBeenCalledWith({
          content: 'hello',
          type: 'regular',
          whisper_to: undefined,
          active_player_ids: undefined
        })
      })
    })
  })

  it('shows the formatting toolbar without focusing the message box', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
    fireEvent.focus(screen.getByRole('combobox', { name: 'Message' }))
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
    fireEvent.blur(screen.getByRole('combobox', { name: 'Message' }))
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
  })

  it('yields height to the message list on a short viewport (#885)', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)

    // Literal classes (DAMP): the compact padding and the toolbar's wrapper
    // are the height budget that keeps Send on screen at 320px.
    const wrapper = screen.getByTestId('composer-dropzone').parentElement as HTMLElement
    expect(wrapper).toHaveClass('short:p-1')

    // Hidden with display:none, not unmounted: the toolbar keeps its state
    // and the draft is untouched, while its buttons leave the tab order and
    // the accessibility tree (an invisible-but-focusable wrapper would not).
    const toolbar = screen.getByRole('toolbar', { name: 'Text formatting' })
    expect(toolbar.parentElement).toHaveClass('short:hidden')
  })

  it('applies bold to the selected text and persists the draft', () => {
    render(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    fireEvent.change(ta, { target: { value: 'hello' } })
    ta.setSelectionRange(0, 5)
    fireEvent.focus(ta)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(ta.value).toBe('**hello**')
    expect(localStorage.getItem('composer_draft_c1')).toBe('**hello**')
  })

  it('keeps the toolbar visible while the mention listbox is open', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    fireEvent.focus(ta)
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
    fireEvent.change(ta, { target: { value: '@He' } })
    expect(screen.getByRole('listbox', { name: 'Mention options' })).toBeInTheDocument()
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
  })

  it('applies a format straight from the always-visible bar without focusing first', async () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    expect(ta).not.toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    // Focused synchronously so iOS treats it as part of the tap.
    expect(ta).toHaveFocus()
    await settleFrame()

    expect(ta.value).toBe('**bold**')
    expect(ta).toHaveFocus()
  })

  it('keeps the formatting bar, options toggle and send button inside the composer shell', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const shell = screen.getByTestId('composer-shell')
    expect(within(shell).getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument()
    expect(within(shell).getByRole('combobox', { name: 'Message' })).toBeInTheDocument()
    expect(within(shell).getByRole('button', { name: 'Toggle options' })).toBeInTheDocument()
    expect(within(shell).getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('puts the focus highlight on the composer shell, not the message box', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    expect(screen.getByTestId('composer-shell').className).toContain('focus-within:border-indigo-500')
    expect(screen.getByRole('combobox', { name: 'Message' }).className).not.toContain('border-gray-300')
  })

  it('tints the whole composer shell in scene mode', () => {
    render(<MessageComposer isGM={true} members={members} onSendMessage={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    expect(screen.getByTestId('composer-shell').className).toContain('bg-parchment')
  })

  it('refuses a format that would exceed the message limit', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    const value = 'a'.repeat(4000)
    fireEvent.change(ta, { target: { value } })
    ta.setSelectionRange(0, 4000)
    fireEvent.focus(ta)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(ta.value).toBe(value)
    expect(screen.getByText(/too long/)).toBeInTheDocument()
  })

  it('applies a format from the overflow sheet on narrow screens', () => {
    setMobileViewport()
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    fireEvent.change(ta, { target: { value: 'hi' } })
    ta.setSelectionRange(0, 2)
    fireEvent.focus(ta)
    fireEvent.click(screen.getByRole('button', { name: 'More formatting options' }))
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))
    expect(ta.value).toBe('*hi*')
  })

  it('keeps focus in the message box after a format from the overflow sheet', () => {
    setMobileViewport()
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    fireEvent.change(ta, { target: { value: 'hi' } })
    ta.setSelectionRange(0, 2)
    // Keyboard path: the three-dot button holds focus when the sheet opens, so
    // the trap's teardown is what used to pull focus back out of the box.
    const more = screen.getByRole('button', { name: 'More formatting options' })
    more.focus()
    fireEvent.click(more)
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))
    expect(ta).toHaveFocus()
    expect(more).not.toHaveFocus()
  })

  it('keeps the cheat sheet open when focus moves into it', () => {
    render(<MessageComposer isGM={false} members={members} onSendMessage={vi.fn()} />)
    const ta = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
    fireEvent.focus(ta)
    fireEvent.click(screen.getByRole('button', { name: 'Markdown cheat sheet' }))
    expect(screen.getByRole('dialog', { name: 'Markdown cheat sheet' })).toBeInTheDocument()
    fireEvent.blur(ta)
    expect(screen.getByRole('dialog', { name: 'Markdown cheat sheet' })).toBeInTheDocument()
  })
})

it('folds the keyboard shortcut into the send button title and drops the floating tip', () => {
  const { getByRole, queryByText } = render(
    <MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />
  )
  const send = getByRole('button', { name: /Send/i })
  expect(send).toHaveAttribute('title', expect.stringMatching(/Enter/))
  // 44px touch target bump
  expect(send).toHaveClass('p-3')
  expect(queryByText(/to send/i)).not.toBeInTheDocument()
})

describe('MessageComposer room capabilities (#621 Phase 2)', () => {
  const members = [{ id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } }] as any[]

  beforeEach(() => {
    localStorage.clear()
    // Non-matching viewport so the options render inline, not in a BottomSheet.
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: true, settingsLoading: false, uploading: false, uploadImage: mockUploadImage,
    } as any)
  })

  const openOptions = () => fireEvent.click(screen.getByRole('button', { name: 'Toggle options' }))

  it('hides the gated controls and explains what is off', () => {
    render(
      <MessageComposer
        channelId="c1"
        isGM
        members={members}
        onSendMessage={vi.fn()}
        capabilities={{ allow_dice: false, allow_scenes: false, allow_npc: false, allow_whispers: false }}
      />
    )
    openOptions()
    expect(screen.queryByRole('button', { name: 'Scene Description' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'NPC Mode' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Whisper/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Turned off in this room: Dice, Scenes, NPCs, Whispers\./)).toBeInTheDocument()
  })

  it('keeps the controls when the room allows them', () => {
    render(
      <MessageComposer
        channelId="c1"
        isGM
        members={members}
        onSendMessage={vi.fn()}
        capabilities={{ allow_dice: true, allow_scenes: true, allow_npc: true, allow_whispers: true }}
      />
    )
    openOptions()
    expect(screen.getByRole('button', { name: 'Scene Description' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'NPC Mode' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Whisper/ })).toBeInTheDocument()
    expect(screen.queryByText(/Turned off in this room/)).not.toBeInTheDocument()
  })

  it('drops an active scene when the room turns scenes off', async () => {
    const onSend = vi.fn()
    const caps = (allow_scenes: boolean) => ({
      allow_dice: true, allow_scenes, allow_npc: true, allow_whispers: true,
    })
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM members={members} onSendMessage={onSend} capabilities={caps(true)} />
    )
    openOptions()
    fireEvent.click(screen.getByRole('button', { name: 'Scene Description' }))
    expect(screen.getByRole('button', { name: 'Scene Description' })).toHaveAttribute('aria-pressed', 'true')

    rerender(
      <MessageComposer channelId="c1" isGM members={members} onSendMessage={onSend} capabilities={caps(false)} />
    )
    expect(screen.queryByRole('button', { name: 'Scene Description' })).not.toBeInTheDocument()

    // The reset cleared isScene: the sent message is plain, not a scene.
    const ta = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(ta, { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: /Send/i }))
    await waitFor(() => expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ type: 'regular' })))
  })

  // jsdom does no layout, so the box metrics the auto-resize effect reads are
  // pinned per element (#722).
  const setBoxMetrics = (
    textarea: HTMLElement,
    metrics: { scrollHeight: number; offsetHeight: number; clientHeight: number },
  ) => {
    Object.defineProperty(textarea, 'scrollHeight', { value: metrics.scrollHeight, configurable: true })
    Object.defineProperty(textarea, 'offsetHeight', { value: metrics.offsetHeight, configurable: true })
    Object.defineProperty(textarea, 'clientHeight', { value: metrics.clientHeight, configurable: true })
  }

  it('grows to fit short content without a scrollbar', () => {
    render(<MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />)
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    // 48px of content + 2px of border: an exact-height box still overflowed
    // before #722, which is what drew the scrollbar.
    setBoxMetrics(textarea, { scrollHeight: 48, offsetHeight: 50, clientHeight: 48 })

    fireEvent.change(textarea, { target: { value: 'hi' } })

    expect(textarea.style.height).toBe('50px')
    expect(textarea.style.overflowY).toBe('hidden')
  })

  it('caps the height and scrolls once the content exceeds it', () => {
    render(<MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />)
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    setBoxMetrics(textarea, { scrollHeight: 400, offsetHeight: 50, clientHeight: 48 })

    fireEvent.change(textarea, { target: { value: 'a'.repeat(400) } })

    expect(textarea.style.height).toBe('152px')
    expect(textarea.style.overflowY).toBe('auto')
  })

  it('re-measures when the message mode changes the font', () => {
    const openOptions = () => fireEvent.click(screen.getByRole('button', { name: 'Toggle options' }))

    render(<MessageComposer channelId="c1" isGM members={members} onSendMessage={vi.fn()} />)
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    setBoxMetrics(textarea, { scrollHeight: 48, offsetHeight: 50, clientHeight: 48 })
    fireEvent.change(textarea, { target: { value: 'a draft in the sans face' } })
    expect(textarea.style.height).toBe('50px')

    // Scene mode swaps in the serif face, which wraps the same draft wider.
    setBoxMetrics(textarea, { scrollHeight: 70, offsetHeight: 50, clientHeight: 48 })
    openOptions()
    fireEvent.click(screen.getByRole('button', { name: 'Scene Description' }))

    expect(textarea.style.height).toBe('72px')
  })

  it('re-measures when the box gets narrower, so a wrapped draft is not clipped', () => {    // jsdom has no ResizeObserver; capture the callback the composer installs.
    let observed: (() => void) | null = null
    class StubResizeObserver {
      constructor(cb: () => void) { observed = cb }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', StubResizeObserver)

    try {
      render(<MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />)
      const textarea = screen.getByRole('combobox', { name: 'Message' })
      setBoxMetrics(textarea, { scrollHeight: 48, offsetHeight: 50, clientHeight: 48 })
      Object.defineProperty(textarea, 'clientWidth', { value: 320, configurable: true })

      fireEvent.change(textarea, { target: { value: 'a wrapped draft' } })
      expect(textarea.style.height).toBe('50px')

      // Same draft, narrower box: the text now needs more lines.
      setBoxMetrics(textarea, { scrollHeight: 70, offsetHeight: 50, clientHeight: 48 })
      Object.defineProperty(textarea, 'clientWidth', { value: 200, configurable: true })
      act(() => observed?.())

      expect(textarea.style.height).toBe('72px')
      expect(textarea.style.overflowY).toBe('hidden')

      // A height-only change (our own write) must not re-run the measurement.
      act(() => observed?.())
      expect(textarea.style.height).toBe('72px')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  describe('focus after a navigation', () => {
    // Opening a channel mounts the composer after the click that started the
    // lazy route; a room switch keeps it mounted and only changes the draft key
    // (#765). Both paths must land the caret in the box.
    const composer = (subChannelId?: string) => (
      <MessageComposer channelId="c1" subChannelId={subChannelId} isGM={false} members={[]} onSendMessage={vi.fn()} />
    )

    const pointerDown = (pointerType?: string) => {
      const event = new Event('pointerdown', { bubbles: true })
      if (pointerType) Object.defineProperty(event, 'pointerType', { value: pointerType })
      document.dispatchEvent(event)
    }

    it('focuses the box with the draft after a room switch remount', async () => {
      localStorage.setItem('composer_draft_c1', 'draft for main')
      localStorage.setItem('composer_draft_c1_room-b', 'draft for room')

      const { unmount } = render(composer())
      expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('draft for main')

      pointerDown('mouse')
      unmount()
      render(composer('room-b'))

      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
      await waitFor(() => expect(textarea).toHaveFocus())
      expect(textarea).toHaveValue('draft for room')
      expect(textarea.selectionStart).toBe('draft for room'.length)
      expect(textarea.selectionEnd).toBe('draft for room'.length)
    })

    it('focuses the box with the room draft when the room changes in place (#765)', async () => {
      localStorage.setItem('composer_draft_c1', 'draft for main')
      localStorage.setItem('composer_draft_c1_room-b', 'draft for room')

      const { rerender } = render(composer())
      expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('draft for main')

      pointerDown('mouse')
      rerender(composer('room-b'))

      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
      await waitFor(() => expect(textarea).toHaveFocus())
      expect(textarea).toHaveValue('draft for room')
      expect(textarea.selectionStart).toBe('draft for room'.length)
    })

    it('focuses the box when a channel opens from the lobby', async () => {
      pointerDown('mouse')
      render(composer())

      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toHaveFocus())
    })

    it('does not focus on a cold load with no pointer input', async () => {
      render(composer())

      await settleFrame()
      expect(screen.getByRole('combobox', { name: 'Message' })).not.toHaveFocus()
    })

    it('does not focus after a touch, so the phone keyboard stays closed', async () => {
      pointerDown('touch')
      render(composer())

      await settleFrame()
      expect(screen.getByRole('combobox', { name: 'Message' })).not.toHaveFocus()
    })

    it('does not focus after a keyboard-driven switch, so room tab arrow keys keep working', async () => {
      fireEvent.keyDown(document, { key: 'ArrowRight' })
      render(composer())

      await settleFrame()
      expect(screen.getByRole('combobox', { name: 'Message' })).not.toHaveFocus()
    })

    it('does not steal focus from another field', async () => {
      const other = document.createElement('input')
      other.setAttribute('aria-label', 'Other field')
      document.body.appendChild(other)

      try {
        other.focus()
        pointerDown('mouse')
        render(composer())

        await settleFrame()
        expect(other).toHaveFocus()
        expect(screen.getByRole('combobox', { name: 'Message' })).not.toHaveFocus()
      } finally {
        other.remove()
      }
    })

    it('does not focus while a modal is open', async () => {
      const dialog = document.createElement('div')
      dialog.setAttribute('role', 'dialog')
      dialog.setAttribute('aria-modal', 'true')
      document.body.appendChild(dialog)

      try {
        pointerDown('mouse')
        render(composer())

        await settleFrame()
        expect(screen.getByRole('combobox', { name: 'Message' })).not.toHaveFocus()
      } finally {
        dialog.remove()
      }
    })

    it('uses the channel name as the Main placeholder', () => {
      render(
        <MessageComposer channelId="c1" roomName="The Den" isGM={false} members={[]} onSendMessage={vi.fn()} />
      )

      expect(screen.getByRole('combobox', { name: 'Message' })).toHaveAttribute('placeholder', 'Message #The Den')
    })

    it('keeps the room name in the placeholder inside a room', () => {
      render(
        <MessageComposer channelId="c1" subChannelId="room-b" roomName="OOC" isGM={false} members={[]} onSendMessage={vi.fn()} />
      )

      expect(screen.getByRole('combobox', { name: 'Message' })).toHaveAttribute('placeholder', 'Message #OOC')
    })
  })

  describe('markdown auto-pair while typing', () => {
    // jsdom never inserts typed characters, so a keystroke is replayed as the
    // browser would: the composer changes the value itself when it pairs or
    // skips, otherwise the character arrives through change.
    const type = async (textarea: HTMLTextAreaElement, char: string, init: Record<string, unknown> = {}) => {
      const before = textarea.value
      const caret = textarea.selectionStart ?? 0
      fireEvent.keyDown(textarea, { key: char, ...init })
      await settleFrame()
      if (textarea.value === before && (textarea.selectionStart ?? 0) === caret) {
        const next = before.slice(0, caret) + char + before.slice(caret)
        fireEvent.change(textarea, { target: { value: next, selectionStart: caret + 1, selectionEnd: caret + 1 } })
      }
    }

    const renderComposer = () =>
      render(<MessageComposer channelId="c1" isGM={false} members={[]} onSendMessage={vi.fn()} />)

    it('pairs bold markers so the caret never has to be moved back', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      // One `*` already leaves the closing marker behind the caret.
      await type(textarea, '*')
      expect(textarea).toHaveValue('**')
      expect(textarea.selectionStart).toBe(1)

      // A second `*` nests into a bold pair.
      await type(textarea, '*')
      expect(textarea).toHaveValue('****')
      expect(textarea.selectionStart).toBe(2)

      // Typing the text lands inside the closers without typing them.
      for (const char of ['b', 'o', 'l', 'd']) await type(textarea, char)
      expect(textarea).toHaveValue('**bold**')
      expect(textarea.selectionStart).toBe(6)

      // Re-typing the closers steps over them instead of doubling them.
      for (const char of ['*', '*']) await type(textarea, char)
      expect(textarea).toHaveValue('**bold**')
      expect(textarea.selectionStart).toBe(8)
    })

    it('pairs italic markers', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      await type(textarea, '*')
      await type(textarea, 'h')
      expect(textarea).toHaveValue('*h*')
      expect(textarea.selectionStart).toBe(2)

      await type(textarea, 'i')
      await type(textarea, '*')
      expect(textarea).toHaveValue('*hi*')
      expect(textarea.selectionStart).toBe(4)
    })

    it('pairs strikethrough markers', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      await type(textarea, '~')
      await type(textarea, '~')
      expect(textarea).toHaveValue('~~~~')
      expect(textarea.selectionStart).toBe(2)

      for (const char of ['o', 'l', 'd', '~', '~']) await type(textarea, char)
      expect(textarea).toHaveValue('~~old~~')
      expect(textarea.selectionStart).toBe(7)
    })

    it('pairs an inline code backtick', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      await type(textarea, '`')
      for (const char of ['r', 'u', 'n']) await type(textarea, char)
      expect(textarea).toHaveValue('`run`')
      expect(textarea.selectionStart).toBe(4)

      await type(textarea, '`')
      expect(textarea).toHaveValue('`run`')
      expect(textarea.selectionStart).toBe(5)
    })

    it('pairs bold after punctuation that can only open', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      for (const char of ['(', '*', '*', 'b', '*', '*']) await type(textarea, char)

      expect(textarea).toHaveValue('(**b**')
      expect(textarea.selectionStart).toBe(6)
    })

    it('keeps italic and bold in the same message from interfering', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      for (const char of ['*', 'a', '*', ' ', '*', '*', 'b', '*', '*']) await type(textarea, char)

      expect(textarea).toHaveValue('*a* **b**')
      expect(textarea.selectionStart).toBe(9)
    })

    it('keeps literal markers inside an inline code span', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      for (const char of ['`', '2', '*', '3', '`']) await type(textarea, char)

      expect(textarea).toHaveValue('`2*3`')
      expect(textarea.selectionStart).toBe(5)
    })

    it('never pairs a table pipe', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      await type(textarea, 'a')
      await type(textarea, '|')
      await type(textarea, 'b')

      expect(textarea).toHaveValue('a|b')
    })

    it('leaves an IME composition alone', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      await type(textarea, 'a')
      fireEvent.keyDown(textarea, { key: '*', isComposing: true })

      expect(textarea).toHaveValue('a')
    })

    it('still pairs on an AltGr combination, which is how some layouts type the marker', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      fireEvent.keyDown(textarea, { key: '~', ctrlKey: true, altKey: true })

      expect(textarea).toHaveValue('~~')
    })

    it('leaves ctrl and cmd shortcuts to the composer', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      fireEvent.keyDown(textarea, { key: '*', ctrlKey: true })
      fireEvent.keyDown(textarea, { key: '*', metaKey: true })

      expect(textarea).toHaveValue('')
    })

    // Soft keyboards type through beforeinput and often carry no usable key.
    const beforeInput = (
      textarea: HTMLTextAreaElement,
      data: string,
      { inputType = 'insertText', isComposing = false }: { inputType?: string; isComposing?: boolean } = {}
    ) => {
      const event = new Event('beforeinput', { bubbles: true, cancelable: true })
      Object.defineProperties(event, {
        inputType: { value: inputType },
        data: { value: data },
        isComposing: { value: isComposing },
      })
      return textarea.dispatchEvent(event)
    }

    it('pairs a marker that arrives through beforeinput, as soft keyboards send it', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      act(() => { beforeInput(textarea, '*') })
      await settleFrame()

      expect(textarea).toHaveValue('**')
      expect(textarea.selectionStart).toBe(1)
      expect(textarea.selectionEnd).toBe(1)
    })

    it('steps over a closer through beforeinput without touching the text', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement
      fireEvent.change(textarea, { target: { value: '**bold**' } })
      textarea.setSelectionRange(7, 7)

      const notPrevented = beforeInput(textarea, '*')

      expect(notPrevented).toBe(false)
      expect(textarea).toHaveValue('**bold**')
      expect(textarea.selectionStart).toBe(8)
    })

    it('ignores composed and multi-character insertions', async () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      beforeInput(textarea, '*', { inputType: 'insertCompositionText' })
      beforeInput(textarea, '**')
      beforeInput(textarea, '*', { isComposing: true })

      expect(textarea).toHaveValue('')
    })

    it('handles a delimiter exactly once, because a handled keydown prevents beforeinput', () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      // fireEvent returns false when the default action was prevented, which is
      // what stops the browser from emitting beforeinput for the same key.
      expect(fireEvent.keyDown(textarea, { key: '*' })).toBe(false)
      expect(textarea).toHaveValue('**')
      expect(fireEvent.keyDown(textarea, { key: 'b' })).toBe(true)
    })

    it('does not pair twice if the browser emits beforeinput after a handled keydown', () => {
      renderComposer()
      const textarea = screen.getByRole('combobox', { name: 'Message' }) as HTMLTextAreaElement

      fireEvent.keyDown(textarea, { key: '*' })
      expect(textarea).toHaveValue('**')

      // Some Android IMEs still send the input event; the character was
      // already handled, so a second pair would leave four markers.
      act(() => { beforeInput(textarea, '*') })

      expect(textarea).toHaveValue('**')
    })
  })
})

describe('MessageComposer room switch safety (#765)', () => {
  const members: any[] = [
    { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } }
  ]

  beforeEach(() => {
    mockUploadImage.mockReset()
    mockAddToast.mockReset()
    localStorage.clear()
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: true,
      settingsLoading: false,
      uploading: false,
      uploadImage: mockUploadImage,
    })
    // Non-matching viewport so the options render inline, not in a BottomSheet.
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any
  })

  it('leaves an upload out of the room the player switched to', async () => {
    let finishUpload: (url: string) => void = () => {}
    mockUploadImage.mockImplementation(() => new Promise(resolve => { finishUpload = resolve }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.change(screen.getByLabelText('Upload Image'), {
      target: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)
    await act(async () => { finishUpload('https://supabase/images/c1/message/u.jpg') })

    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('')
    expect(mockAddToast).not.toHaveBeenCalled()
  })

  it('leaves a dropped upload out of the room the player switched to', async () => {
    let finishUpload: (url: string) => void = () => {}
    mockUploadImage.mockImplementation(() => new Promise(resolve => { finishUpload = resolve }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.drop(screen.getByTestId('composer-dropzone'), {
      dataTransfer: { files: [new File(['data'], 'map.png', { type: 'image/png' })] },
    })

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)
    await act(async () => { finishUpload('https://supabase/images/c1/message/u.jpg') })

    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('')
  })

  it('keeps the new room draft when an earlier send resolves', async () => {
    let finishSend: () => void = () => {}
    const onSend = vi.fn(() => new Promise<void>(resolve => { finishSend = resolve }))
    localStorage.setItem('composer_draft_c1_room-b', 'room draft')

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'main text' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={false} members={members} onSendMessage={onSend} />)
    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('room draft')

    await act(async () => { finishSend() })

    // The sent room's draft is gone; the room on screen keeps its text.
    expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('room draft')
    expect(localStorage.getItem('composer_draft_c1')).toBeNull()
    expect(localStorage.getItem('composer_draft_c1_room-b')).toBe('room draft')
  })

  it('leaves an NPC portrait out of the room the player switched to', async () => {
    let finishUpload: (url: string) => void = () => {}
    mockUploadImage.mockImplementation(() => new Promise(resolve => { finishUpload = resolve }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('Upload NPC portrait'), {
      target: { files: [new File(['data'], 'king.png', { type: 'image/png' })] },
    })

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)
    await act(async () => { finishUpload('https://supabase/images/c1/npc/u.jpg') })

    // Re-entering NPC mode offers a fresh portrait, not the upload that was
    // started while the room was still Main.
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    expect(screen.getByAltText('NPC portrait preview')).not.toHaveAttribute(
      'src',
      'https://supabase/images/c1/npc/u.jpg',
    )
  })

  it('keeps a draft edited after send, even on a room round trip', async () => {
    let finishSend: () => void = () => {}
    const onSend = vi.fn(() => new Promise<void>(resolve => { finishSend = resolve }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'main text' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    // Leave Main and come back before the slow send resolves.
    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={false} members={members} onSendMessage={onSend} />)
    rerender(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'main text edited' } })

    await act(async () => { finishSend() })

    // The room key matches again, but the editor holds a newer draft.
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    expect(textarea).toHaveValue('main text edited')
    expect(localStorage.getItem('composer_draft_c1')).toBe('main text edited')
  })

  it('does not let a Main send in flight hold the new room disabled', async () => {
    const pending: Array<() => void> = []
    const onSend = vi.fn(() => new Promise<void>(resolve => { pending.push(resolve) }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'main text' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={false} members={members} onSendMessage={onSend} />)
    fireEvent.change(textarea, { target: { value: 'room text' } })
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()

    // A send started here stays pending even after the Main one settles.
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    await act(async () => { pending[0]() })
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    await act(async () => { pending[1]() })
    fireEvent.change(textarea, { target: { value: 'next' } })
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  })

  it('closes the NPC portrait picker when the room changes', () => {
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.click(screen.getByLabelText('Choose NPC portrait'))
    expect(screen.getByRole('dialog', { name: 'Choose NPC Portrait' })).toBeInTheDocument()

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)

    expect(screen.queryByRole('dialog', { name: 'Choose NPC Portrait' })).not.toBeInTheDocument()
  })

  it('tracks pending sends per draft across a round trip', async () => {
    const pending: Array<() => void> = []
    const onSend = vi.fn(() => new Promise<void>(resolve => { pending.push(resolve) }))
    const send = () => screen.getByRole('button', { name: 'Send' })

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'main text' } })
    fireEvent.click(send())
    expect(send()).toBeDisabled()

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={false} members={members} onSendMessage={onSend} />)
    fireEvent.change(textarea, { target: { value: 'room text' } })
    fireEvent.click(send())
    expect(send()).toBeDisabled()

    // The room send settles first: it frees only its own draft.
    await act(async () => { pending[1]() })
    fireEvent.change(textarea, { target: { value: 'room again' } })
    expect(send()).toBeEnabled()

    // Back in Main, its original send is still pending.
    rerender(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />)
    expect(send()).toBeDisabled()

    await act(async () => { pending[0]() })
    fireEvent.change(textarea, { target: { value: 'main again' } })
    expect(send()).toBeEnabled()
  })

  it('ignores a Cmd+Enter submit while the draft already has a send in flight', async () => {
    const pending: Array<() => void> = []
    const onSend = vi.fn(() => new Promise<void>(resolve => { pending.push(resolve) }))

    render(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />)
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'hello' } })

    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true })
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true })

    expect(onSend).toHaveBeenCalledTimes(1)
    await act(async () => { pending[0]() })
  })

  it('keeps the draft when the send is unconfirmed and replays its request id', async () => {
    const onSend = vi.fn()
      .mockResolvedValueOnce({ status: 'unconfirmed', clientRequestId: 'rid-1' })
      .mockResolvedValueOnce({ status: 'sent', clientRequestId: 'rid-1' })

    render(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />)
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    // Nothing on screen can offer Retry, so the text stays and the player is told.
    expect(await screen.findByText('Message was not confirmed. Check the room before resending.')).toBeInTheDocument()
    expect(textarea).toHaveValue('hello')

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2))
    // The resend replays the same request id: a write that landed without
    // returning a row cannot post twice.
    expect(onSend).toHaveBeenLastCalledWith(expect.anything(), { clientRequestId: 'rid-1' })
  })

  it('does not replay an unconfirmed request id for a different recipient', async () => {
    const whisperMembers = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', profile: { display_name: 'P1' } },
      { id: 'm2', user_id: 'u2', character_name: 'Sidekick', profile: { display_name: 'P2' } },
    ] as any[]
    const onSend = vi.fn()
      .mockResolvedValueOnce({ status: 'unconfirmed', clientRequestId: 'rid-a' })
      .mockResolvedValueOnce({ status: 'sent', clientRequestId: 'rid-b' })

    render(<MessageComposer channelId="c1" isGM={true} members={whisperMembers} onSendMessage={onSend} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'psst' } })
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Hero/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByText('Message was not confirmed. Check the room before resending.')

    // Same text, different recipient: a fresh request, not a replay of A's.
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Sidekick/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2))
    expect(onSend.mock.calls[1]).toHaveLength(1)
  })

  it('keeps an unconfirmed id while another draft sends successfully', async () => {
    const results: Array<'unconfirmed' | 'sent'> = ['unconfirmed', 'sent', 'sent']
    let call = 0
    const onSend = vi.fn((_payload: unknown, _options?: { clientRequestId?: string }) =>
      Promise.resolve({ status: results[call++], clientRequestId: `rid-${call}` }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />
    )
    const textarea = screen.getByRole('combobox', { name: 'Message' })
    fireEvent.change(textarea, { target: { value: 'main text' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByText('Message was not confirmed. Check the room before resending.')

    // A successful send in another room must not settle Main's retry id.
    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={false} members={members} onSendMessage={onSend} />)
    fireEvent.change(textarea, { target: { value: 'room text' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2))

    // Back in Main, the resend still replays Main's own request id.
    rerender(<MessageComposer channelId="c1" isGM={false} members={members} onSendMessage={onSend} />)
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(3))
    expect(onSend.mock.calls[2][1]).toEqual({ clientRequestId: 'rid-1' })
  })

  it('discards a portrait uploaded in an earlier visit to the same room', async () => {
    let finishUpload: (url: string) => void = () => {}
    mockUploadImage.mockImplementation(() => new Promise(resolve => { finishUpload = resolve }))

    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('NPC Mode'))
    fireEvent.change(screen.getByLabelText('Upload NPC portrait'), {
      target: { files: [new File(['data'], 'king.png', { type: 'image/png' })] },
    })

    // Leave and come back: the draft key matches again, the composition does not.
    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)
    rerender(<MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />)
    await act(async () => { finishUpload('https://supabase/images/c1/npc/u.jpg') })

    fireEvent.click(screen.getByLabelText('NPC Mode'))
    expect(screen.getByAltText('NPC portrait preview')).not.toHaveAttribute(
      'src',
      'https://supabase/images/c1/npc/u.jpg',
    )
  })

  it('drops scene mode when the room changes', () => {
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByLabelText('Scene Description'))
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByLabelText('Edit Scene')).toBeInTheDocument()

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)

    expect(screen.queryByLabelText('Edit Scene')).not.toBeInTheDocument()
  })

  it('drops a queued whisper when the room changes', () => {
    const { rerender } = render(
      <MessageComposer channelId="c1" isGM={true} members={members} onSendMessage={vi.fn()} />
    )
    fireEvent.click(screen.getByLabelText('Toggle options'))
    fireEvent.click(screen.getByRole('button', { name: /Whisper/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Hero/ }))
    fireEvent.click(screen.getByLabelText('Toggle options'))
    expect(screen.getByLabelText('Edit Whisper: Hero')).toBeInTheDocument()

    rerender(<MessageComposer channelId="c1" subChannelId="room-b" isGM={true} members={members} onSendMessage={vi.fn()} />)

    expect(screen.queryByLabelText('Edit Whisper: Hero')).not.toBeInTheDocument()
  })
})
