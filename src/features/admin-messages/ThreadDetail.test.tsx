import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ThreadDetail } from './ThreadDetail'
import type { Thread, Message } from './types'
import { useAuth } from '../auth/useAuth'
import { useIsServerAdmin } from '../../hooks/useIsServerAdmin'
import { useAdminMessages } from './useAdminMessages'
import { useAdminThreadActions } from './useAdminThreads'

vi.mock('../auth/useAuth', () => ({
  useAuth: vi.fn()
}))

vi.mock('../../hooks/useIsServerAdmin', () => ({
  useIsServerAdmin: vi.fn()
}))

vi.mock('./useAdminMessages', () => ({
  useAdminMessages: vi.fn()
}))

vi.mock('./useAdminThreads', () => ({
  useAdminThreadActions: vi.fn()
}))

vi.mock('./PollThreadDetail', () => ({
  PollThreadDetail: ({ thread }: { thread: { id: string } }) => <div>Poll detail {thread.id}</div>,
}))

const mockThread: Thread = {
  id: 'thread-1',
  type: 'announcement',
  subject: 'Test Announcement',
  gm_id: null,
  audience: 'gms',
  created_by: 'user-admin',
  last_message_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  creator: { display_name: 'Admin', avatar_url: null },
  gm: undefined,
  unread: true
}

const mockMessage: Message = {
  id: 'msg-1',
  content: 'Hello world',
  sender_id: 'user-admin',
  thread_id: 'thread-1',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  is_deleted: false,
  is_system: false,
  sender: { display_name: 'Admin', avatar_url: null }
}

const mockSystemThread: Thread = {
  ...mockThread,
  id: 'thread-sys',
  type: 'system',
  subject: 'System',
  audience: null,
}

const mockSystemMessage: Message = {
  id: 'msg-sys',
  content: '**Blocked upload** [Evil](/admin?user=u9)',
  sender_id: null,
  thread_id: 'thread-sys',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  is_deleted: false,
  is_system: true,
  sender: null,
}

describe('ThreadDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(useAuth).mockReturnValue({ user: { id: 'user-admin' } } as any)
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: true, loading: false })
    vi.mocked(useAdminMessages).mockReturnValue({
      messages: [], loading: false, hasMore: false, loadMore: vi.fn(),
      refetch: vi.fn(), error: null,
      sendReply: vi.fn().mockResolvedValue(true),
      deleteMessage: vi.fn().mockResolvedValue(true)
    } as any)
    vi.mocked(useAdminThreadActions).mockReturnValue({
      createThread: vi.fn(), deleteThread: vi.fn().mockResolvedValue(true)
    } as any)
  })

  it('shows loading state', () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [], loading: true } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByText('Loading...')).toBeInTheDocument()
  })

  it('renders messages', () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByText('Hello world')).toBeInTheDocument()
    // Literal 44px floor (UX audit): back, delete-thread and message delete.
    expect(screen.getByLabelText('Back to messages')).toHaveClass('min-h-11', 'min-w-11')
    expect(screen.getByLabelText('Delete thread')).toHaveClass('min-h-11', 'min-w-11')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('min-h-11')
  })

  it('inverts prose on own bubbles so text stays legible on the indigo background (#590)', () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    const prose = screen.getByText('Hello world').closest('.prose')
    expect(prose).toHaveClass('prose-invert')
  })

  it("keeps the normal prose palette on other people's bubbles (#590)", () => {
    const other: Message = { ...mockMessage, sender_id: 'someone-else' }
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [other], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    const prose = screen.getByText('Hello world').closest('.prose')
    expect(prose).toHaveClass('dark:prose-invert')
    expect(prose).not.toHaveClass('prose-invert')
  })

  it('calls loadMore when Load earlier messages is clicked', () => {
    const loadMore = vi.fn()
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false, hasMore: true, loadMore } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    fireEvent.click(screen.getByText('Load earlier messages'))
    expect(loadMore).toHaveBeenCalled()
  })

  it('keeps the viewport anchored when loading earlier messages', async () => {
    const olderMsg = { ...mockMessage, id: 'old' }
    let rerenderFn: (ui: React.ReactElement) => void
    let scroller: HTMLElement
    const holder: any = {
      messages: [mockMessage], loading: false, hasMore: true,
      loadMore: vi.fn(async () => {
        // Prepending older messages grows the scroll container.
        Object.defineProperty(scroller, 'scrollHeight', { value: 200, configurable: true })
        holder.messages = [olderMsg, mockMessage]
        rerenderFn(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
      }),
      refetch: vi.fn(), error: null,
      sendReply: vi.fn(), deleteMessage: vi.fn()
    }
    vi.mocked(useAdminMessages).mockReturnValue(holder)
    const { container, rerender } = render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    rerenderFn = rerender
    scroller = container.querySelector('.overflow-y-auto') as HTMLElement
    Object.defineProperty(scroller, 'scrollHeight', { value: 100, configurable: true })
    Object.defineProperty(scroller, 'scrollTop', { value: 50, configurable: true, writable: true })

    fireEvent.click(screen.getByText('Load earlier messages'))

    // Viewport restored to the pre-load position instead of jumping to bottom.
    await waitFor(() => expect(scroller.scrollTop).toBe(150))
  })

  it('shows error banner and retries via refetch', () => {
    const refetch = vi.fn()
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [], loading: false, error: new Error('boom'), refetch } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByText("Couldn't load messages.")).toBeInTheDocument()
    fireEvent.click(screen.getByText('Retry'))
    expect(refetch).toHaveBeenCalled()
  })

  it('renders deleted message placeholder', () => {
    const deleted: Message = { ...mockMessage, is_deleted: true, content: '' }
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [deleted], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByText('[Message deleted]')).toBeInTheDocument()
  })

  it('shows announcement title for announcement thread', () => {
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByText('Test Announcement')).toBeInTheDocument()
  })

  it('hides the reply box on an announcement for a non-admin', () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: false, loading: false })
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.queryByPlaceholderText('Type a reply...')).not.toBeInTheDocument()
  })

  it('keeps the reply box on an announcement for the server admin', () => {
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByPlaceholderText('Type a reply...')).toBeInTheDocument()
  })

  it('keeps the reply box on a DM for a non-admin', () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: false, loading: false })
    const dmThread: Thread = { ...mockThread, type: 'dm', subject: null, gm_id: 'gm-1' }
    render(<ThreadDetail thread={dmThread} onBack={vi.fn()} />)
    expect(screen.getByPlaceholderText('Type a reply...')).toBeInTheDocument()
  })

  it('hides the reply box on a system thread for a non-admin', () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: false, loading: false })
    render(<ThreadDetail thread={mockSystemThread} onBack={vi.fn()} />)
    expect(screen.queryByPlaceholderText('Type a reply...')).not.toBeInTheDocument()
  })

  it('shows DM title for non-admin viewing DM', () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: false, loading: false })
    const dmThread: Thread = { ...mockThread, type: 'dm', subject: null, gm_id: 'gm-1', gm: { display_name: 'GM Bob', avatar_url: null } }
    render(<ThreadDetail thread={dmThread} onBack={vi.fn()} />)
    expect(screen.getByText('Server Admin')).toBeInTheDocument()
  })

  it('shows GM name for admin viewing DM', () => {
    const dmThread: Thread = { ...mockThread, type: 'dm', subject: null, gm_id: 'gm-1', gm: { display_name: 'GM Bob', avatar_url: null } }
    render(<ThreadDetail thread={dmThread} onBack={vi.fn()} />)
    expect(screen.getByText('GM Bob')).toBeInTheDocument()
  })

  it('sends reply via the hook and clears the input on success', async () => {
    const sendReply = vi.fn().mockResolvedValue(true)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [], loading: false, sendReply } as any)

    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)

    const textarea = screen.getByPlaceholderText('Type a reply...')
    fireEvent.change(textarea, { target: { value: 'My reply' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(sendReply).toHaveBeenCalledWith('My reply')
    })
    await waitFor(() => {
      expect(textarea).toHaveValue('')
    })
  })

  it('shows an inline error on reply failure', async () => {
    const sendReply = vi.fn().mockResolvedValue(false)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [], loading: false, sendReply } as any)

    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)

    const textarea = screen.getByPlaceholderText('Type a reply...')
    fireEvent.change(textarea, { target: { value: 'My reply' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't send your reply. Tap Send to retry.")
    })
  })

  it('sends reply on Enter key (not Shift+Enter)', async () => {
    const sendReply = vi.fn().mockResolvedValue(true)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [], loading: false, sendReply } as any)

    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)

    const textarea = screen.getByPlaceholderText('Type a reply...')
    fireEvent.change(textarea, { target: { value: 'Quick reply' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })

    await waitFor(() => {
      expect(sendReply).toHaveBeenCalledWith('Quick reply')
    })
  })

  it('shows delete thread button for server admin', () => {
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByTitle('Delete Thread')).toBeInTheDocument()
  })

  it('navigates back after a successful thread delete', async () => {
    const onBack = vi.fn()
    const deleteThread = vi.fn().mockResolvedValue(true)
    vi.mocked(useAdminThreadActions).mockReturnValue({ createThread: vi.fn(), deleteThread } as any)

    render(<ThreadDetail thread={mockThread} onBack={onBack} />)
    fireEvent.click(screen.getByTitle('Delete Thread'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete this entire thread?' })).getByRole('button', { name: 'Delete Thread' }))

    await waitFor(() => {
      expect(deleteThread).toHaveBeenCalledWith('thread-1')
      expect(onBack).toHaveBeenCalled()
    })
  })

  it('does not navigate back when the thread delete fails', async () => {
    const onBack = vi.fn()
    const deleteThread = vi.fn().mockResolvedValue(false)
    vi.mocked(useAdminThreadActions).mockReturnValue({ createThread: vi.fn(), deleteThread } as any)

    render(<ThreadDetail thread={mockThread} onBack={onBack} />)
    fireEvent.click(screen.getByTitle('Delete Thread'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete this entire thread?' })).getByRole('button', { name: 'Delete Thread' }))

    await waitFor(() => {
      expect(deleteThread).toHaveBeenCalledWith('thread-1')
    })
    // Failed delete must look failed: no navigation, thread stays on screen
    // (the hook has already surfaced the error toast).
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByText('Test Announcement')).toBeInTheDocument()
  })

  it('does not delete thread when confirm cancelled', async () => {
    const onBack = vi.fn()
    const deleteThread = vi.fn()
    vi.mocked(useAdminThreadActions).mockReturnValue({ createThread: vi.fn(), deleteThread } as any)

    render(<ThreadDetail thread={mockThread} onBack={onBack} />)
    fireEvent.click(screen.getByTitle('Delete Thread'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onBack).not.toHaveBeenCalled()
    expect(deleteThread).not.toHaveBeenCalled()
  })

  it('shows delete message button for own message', () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('deletes a message via the hook on confirm', async () => {
    const deleteMessage = vi.fn().mockResolvedValue(true)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false, deleteMessage } as any)

    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete this message?' })).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(deleteMessage).toHaveBeenCalledWith('msg-1')
    })
  })

  const mockMatchMedia = (matches: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any
  }

  it('scrolls to the newest message instantly when prefers-reduced-motion is set (UX-6)', () => {
    mockMatchMedia(true)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto' })
  })

  it('smooth-scrolls to the newest message when motion is allowed (UX-6)', () => {
    mockMatchMedia(false)
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' })
  })

  it('shows the subject as title for a system thread', () => {
    render(<ThreadDetail thread={mockSystemThread} onBack={vi.fn()} />)
    expect(screen.getByText('System')).toBeInTheDocument()
    expect(screen.getByText('System messages')).toBeInTheDocument()
  })

  it('renders a system alert as a notice card without a delete affordance', async () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockSystemMessage], loading: false } as any)
    render(<ThreadDetail thread={mockSystemThread} onBack={vi.fn()} />)
    expect(await screen.findByText('System', { selector: 'span.text-xs' })).toBeInTheDocument()
    expect(await screen.findByText('Blocked upload')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('points system alert links at the admin console', async () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockSystemMessage], loading: false } as any)
    render(<ThreadDetail thread={mockSystemThread} onBack={vi.fn()} />)
    expect(await screen.findByRole('link', { name: 'Evil' })).toHaveAttribute('href', '/admin?user=u9')
  })

  it('renders single newlines as line breaks in admin messages', () => {
    const msg: Message = { ...mockMessage, id: 'msg-br', content: 'Kind Regards,\nAlvaro' }
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [msg], loading: false } as any)
    const { container } = render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(container.querySelector('br')).not.toBeNull()
  })

  it('uses white list markers on own bubbles so lists stay legible on the indigo background', () => {
    const msg: Message = { ...mockMessage, id: 'msg-list', content: '- one\n- two' }
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [msg], loading: false } as any)
    const { container } = render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    const prose = container.querySelector('.prose')!
    expect(prose).toHaveClass('prose-li:marker:text-white')
    expect(prose).toHaveClass('prose-ol:marker:text-white')
  })

  it('uses the default paragraph spacing instead of the tight my-1 clamp', () => {
    vi.mocked(useAdminMessages).mockReturnValue({ messages: [mockMessage], loading: false } as any)
    const { container } = render(<ThreadDetail thread={mockThread} onBack={vi.fn()} />)
    expect(container.querySelector('.prose')!.className).not.toContain('prose-p:my-1')
  })

  it('delegates a poll thread to the poll detail view', () => {
    const pollThread: Thread = { ...mockThread, id: 'thread-poll', type: 'poll' }
    render(<ThreadDetail thread={pollThread} onBack={vi.fn()} />)
    expect(screen.getByText('Poll detail thread-poll')).toBeInTheDocument()
  })
})
