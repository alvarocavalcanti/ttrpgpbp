import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useEffect, useState } from 'react'
import { ChannelView } from './ChannelView'
import { useChannel } from './useChannel'
import { useMessages } from '../chat/useMessages'
import { useMessageFavorites } from '../chat/useMessageFavorites'
import { useMarkMessageUnread } from '../chat/useMarkMessageUnread'
import { useSubChannels } from './useSubChannels'
import { useSubChannelUnread } from './useSubChannelUnread'
import { usePendingJoinRequests } from './usePendingJoinRequests'
import { useSafetyCardEvents } from './useSafetyCardEvents'
import { usePushNotifications } from '../notifications/usePushNotifications'
import { notifyChannelRead, refreshAppBadge } from '../../lib/channelRead'
import { supabase } from '../../lib/supabase'
import { trackEvent } from '../../lib/analytics'
import { clearRealtimeStatus, reportRealtimeStatus } from '../../lib/realtime'
import { MemoryRouter, Route, Routes, useNavigate, useLocation, Link } from 'react-router-dom'
import { ToastProvider } from '../../contexts/ToastContext'

vi.mock('./useChannel', () => ({
  useChannel: vi.fn()
}))

vi.mock('../chat/useMessages', () => ({
  useMessages: vi.fn()
}))

vi.mock('../chat/useMessageFavorites', () => ({
  useMessageFavorites: vi.fn()
}))

vi.mock('../chat/useMarkMessageUnread', () => ({
  useMarkMessageUnread: vi.fn()
}))

vi.mock('./useSubChannels', () => ({
  useSubChannels: vi.fn()
}))

vi.mock('./useSubChannelUnread', () => ({
  useSubChannelUnread: vi.fn()
}))

vi.mock('./usePendingJoinRequests', () => ({
  usePendingJoinRequests: vi.fn()
}))

vi.mock('../auth/useAuth', () => ({
  useAuth: vi.fn().mockReturnValue({ user: { id: 'user1' } })
}))

vi.mock('../notifications/usePushNotifications', () => ({
  usePushNotifications: vi.fn()
}))

vi.mock('../../lib/channelRead', () => ({
  notifyChannelRead: vi.fn(),
  refreshAppBadge: vi.fn()
}))

vi.mock('../../lib/analytics', () => ({
  trackEvent: vi.fn(),
}))

vi.mock('../search/SearchModal', () => ({
  SearchModal: ({ onClose, onJumpToMessage }: any) => (
    <div data-testid="search-modal">
      <button type="button" onClick={onClose}>Close Search</button>
      <button type="button" onClick={() => { onJumpToMessage('msg1'); onClose(); }}>Jump to msg1</button>
    </div>
  )
}))

vi.mock('./useSafetyCardEvents', () => ({
  useSafetyCardEvents: vi.fn()
}))

vi.mock('./CampaignNotesModal', () => ({
  CampaignNotesModal: ({ initialScope, readOnly }: any) => (
    <div data-testid="campaign-notes-modal" data-scope={initialScope} data-readonly={String(readOnly)} />
  ),
}))

const updateStatusMock = vi.hoisted(() => vi.fn())

vi.mock('./useChannelStatus', () => ({
  useChannelStatus: () => ({ updateStatus: updateStatusMock })
}))

const useMessagesMock = () => (useMessages as unknown as () => any)()

// Room hooks default to "no rooms" so ChannelView renders the legacy layout;
// room-specific tests override these.
beforeEach(() => {
  vi.mocked(useSubChannels).mockReturnValue({
    subChannels: [],
    archivedRooms: [],
    loading: false,
    error: null,
    create: vi.fn(),
    rename: vi.fn(),
    setArchived: vi.fn(),
    remove: vi.fn(),
    patchRoomStatus: vi.fn(),
    refetch: vi.fn(),
  } as any)
  vi.mocked(useSubChannelUnread).mockReturnValue({ counts: {}, markRoomRead: vi.fn(), markMainRead: vi.fn(), refetch: vi.fn(), waitForReads: vi.fn().mockResolvedValue(undefined) } as any)
  // No pending applications unless a test says otherwise (#674).
  vi.mocked(usePendingJoinRequests).mockReturnValue({
    requests: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    decide: vi.fn(),
  } as any)
  // ChannelView reads this on every render. Set it here rather than relying on
  // a value left behind by an earlier describe: `vi.restoreAllMocks` in one
  // block wipes it for every block after it, and a filtered run never sets it
  // at all.
  vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage: vi.fn().mockResolvedValue(null) } as any)
})

describe('ChannelView search functionality', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: false,
      retryCatchUp: vi.fn(),
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn(),
      // #806: the mark-unread handler waits for in-flight reads before writing.
      waitForReads: vi.fn().mockResolvedValue(undefined)
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      toggleReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    // #806: the mark-unread write succeeds unless a test says otherwise.
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage: vi.fn().mockResolvedValue(null) } as any)
  })

  it('toggles search modal', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    // Initially modal is not there
    expect(screen.queryByTestId('search-modal')).not.toBeInTheDocument()

    // Click search button
    fireEvent.click(screen.getByText('Search'))
    expect(screen.getByTestId('search-modal')).toBeInTheDocument()

    // Click close in the mock modal
    fireEvent.click(screen.getByText('Close Search'))
    expect(screen.queryByTestId('search-modal')).not.toBeInTheDocument()
  })

  it('marks another player’s message unread and holds the read mark until the surface changes (#806)', async () => {
    const markUnreadMessage = vi.fn().mockResolvedValue(null)
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage } as any)
    const refetchRoomUnread = vi.fn()
    vi.mocked(useSubChannelUnread).mockReturnValue({ counts: {}, markRoomRead: vi.fn(), markMainRead: vi.fn(), refetch: refetchRoomUnread, waitForReads: vi.fn().mockResolvedValue(undefined) } as any)
    // History has loaded, so the read gate is open before the click.
    vi.mocked(useMessages).mockImplementation(((_id: string, _subId: unknown, onLoaded?: () => void) => {
      useEffect(() => { onLoaded?.() }, [onLoaded])
      return {
        messages: [{
          id: 'msg1', channel_id: 'c1', sub_channel_id: null, content: 'from a teammate',
          type: 'regular', sender_id: 'user2', created_at: new Date().toISOString(),
        }],
        reactions: {},
        loading: false,
        sendMessage: vi.fn(),
        editMessage: vi.fn(),
        deleteMessage: vi.fn(),
        sendDiceRoll: vi.fn(),
        toggleReaction: vi.fn().mockResolvedValue(undefined),
        jumpToMessage: vi.fn().mockResolvedValue('found'),
      }
    }) as never)
    const gate = () => vi.mocked(useSubChannelUnread).mock.calls.at(-1)![2]!()

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    await waitFor(() => expect(gate()).toBe(true))
    fireEvent.click(screen.getByLabelText('Mark as unread'))

    await waitFor(() => expect(markUnreadMessage).toHaveBeenCalledWith('msg1'))
    await waitFor(() => expect(screen.getByText("Marked as unread. You'll see it in the Lobby.")).toBeInTheDocument())
    // The hold closes the gate for this surface only, so the live read marks
    // cannot erase the rewind the RPC just wrote.
    expect(gate()).toBe(false)
    expect(refreshAppBadge).toHaveBeenCalledWith('user1', true)
    // The room tabs read their own counts, so the marked surface must refetch
    // or it would keep showing "read" until the channel remounts.
    expect(refetchRoomUnread).toHaveBeenCalled()
  })

  it('waits for in-flight reads before rewinding the mark (#806)', async () => {
    const markUnreadMessage = vi.fn().mockResolvedValue(null)
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage } as any)
    let releaseReads!: () => void
    const inFlightRead = new Promise<void>(resolve => { releaseReads = resolve })
    const waitForReads = vi.fn(() => inFlightRead)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn(),
      waitForReads,
    } as any)
    vi.mocked(useMessages).mockImplementation(((_id: string, _subId: unknown, onLoaded?: () => void) => {
      useEffect(() => { onLoaded?.() }, [onLoaded])
      return {
        messages: [{
          id: 'msg1', channel_id: 'c1', sub_channel_id: null, content: 'from a teammate',
          type: 'regular', sender_id: 'user2', created_at: new Date().toISOString(),
        }],
        reactions: {}, loading: false,
        sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
        toggleReaction: vi.fn(), jumpToMessage: vi.fn(),
      }
    }) as never)
    const gate = () => vi.mocked(useSubChannelUnread).mock.calls.at(-1)![2]!()

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )
    await waitFor(() => expect(gate()).toBe(true))

    fireEvent.click(screen.getByLabelText('Mark as unread'))
    // The read mark may still change on the server: the rewind must wait.
    expect(waitForReads).toHaveBeenCalled()
    expect(markUnreadMessage).not.toHaveBeenCalled()

    await act(async () => { releaseReads() })
    await waitFor(() => expect(markUnreadMessage).toHaveBeenCalledWith('msg1'))
  })

  it('keeps an earlier unread hold when a later mark fails (#806)', async () => {
    const markUnreadMessage = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ message: 'Message not found.' })
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage } as any)
    vi.mocked(useMessages).mockImplementation(((_id: string, _subId: unknown, onLoaded?: () => void) => {
      useEffect(() => { onLoaded?.() }, [onLoaded])
      return {
        messages: [{
          id: 'msg1', channel_id: 'c1', sub_channel_id: null, content: 'from a teammate',
          type: 'regular', sender_id: 'user2', created_at: new Date().toISOString(),
        }],
        reactions: {}, loading: false,
        sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
        toggleReaction: vi.fn(), jumpToMessage: vi.fn(),
      }
    }) as never)
    const gate = () => vi.mocked(useSubChannelUnread).mock.calls.at(-1)![2]!()
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )
    await waitFor(() => expect(gate()).toBe(true))

    fireEvent.click(screen.getByLabelText('Mark as unread'))
    await waitFor(() => expect(gate()).toBe(false))

    // Second attempt fails: releasing the hold here would let the next read
    // erase the mark that already succeeded.
    fireEvent.click(screen.getByLabelText('Mark as unread'))
    await waitFor(() => expect(markUnreadMessage).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByText('Could not mark that message as unread.')).toBeInTheDocument())
    expect(gate()).toBe(false)
  })

  it('releases the unread hold when the viewer moves to another surface (#806)', async () => {    const markUnreadMessage = vi.fn().mockResolvedValue(null)
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage } as any)
    vi.mocked(useMessages).mockImplementation(((_id: string, _subId: unknown, onLoaded?: () => void) => {
      // No dep array: the gate re-closes on every channel/room switch, so the
      // mock has to re-open it the way a real history load would.
      useEffect(() => { onLoaded?.() })
      return {
        messages: [{
          id: 'msg1', channel_id: 'c1', sub_channel_id: null, content: 'from a teammate',
          type: 'regular', sender_id: 'user2', created_at: new Date().toISOString(),
        }],
        reactions: {},
        loading: false,
        sendMessage: vi.fn(),
        editMessage: vi.fn(),
        deleteMessage: vi.fn(),
        sendDiceRoll: vi.fn(),
        toggleReaction: vi.fn().mockResolvedValue(undefined),
        jumpToMessage: vi.fn().mockResolvedValue('found'),
      }
    }) as never)
    const gate = () => vi.mocked(useSubChannelUnread).mock.calls.at(-1)![2]!()

    function NavProbe() {
      const navigate = useNavigate()
      return (
        <>
          <button type="button" onClick={() => navigate('/channel/c2')} data-testid="to-c2">c2</button>
          <button type="button" onClick={() => navigate('/channel/c1')} data-testid="to-c1">c1</button>
        </>
      )
    }

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<><ChannelView /><NavProbe /></>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    await waitFor(() => expect(gate()).toBe(true))
    fireEvent.click(screen.getByLabelText('Mark as unread'))
    await waitFor(() => expect(gate()).toBe(false))

    // Leaving the surface ends the hold, and coming back must read normally
    // again — otherwise the marked surface would stay unread forever.
    fireEvent.click(screen.getByTestId('to-c2'))
    await waitFor(() => expect(gate()).toBe(true))
    fireEvent.click(screen.getByTestId('to-c1'))
    await waitFor(() => expect(gate()).toBe(true))
  })

  it('keeps reading normally when the mark-unread write fails (#806)', async () => {
    const markUnreadMessage = vi.fn().mockResolvedValue({ message: 'Message not found.' })
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage } as any)
    vi.mocked(useMessages).mockImplementation(((_id: string, _subId: unknown, onLoaded?: () => void) => {
      useEffect(() => { onLoaded?.() }, [onLoaded])
      return {
        messages: [{
          id: 'msg1', channel_id: 'c1', sub_channel_id: null, content: 'from a teammate',
          type: 'regular', sender_id: 'user2', created_at: new Date().toISOString(),
        }],
        reactions: {},
        loading: false,
        sendMessage: vi.fn(),
        editMessage: vi.fn(),
        deleteMessage: vi.fn(),
        sendDiceRoll: vi.fn(),
        toggleReaction: vi.fn().mockResolvedValue(undefined),
        jumpToMessage: vi.fn().mockResolvedValue('found'),
      }
    }) as never)
    const gate = () => vi.mocked(useSubChannelUnread).mock.calls.at(-1)![2]!()
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    await waitFor(() => expect(gate()).toBe(true))
    fireEvent.click(screen.getByLabelText('Mark as unread'))

    await waitFor(() => expect(screen.getByText('Could not mark that message as unread.')).toBeInTheDocument())
    // A failed write must not freeze the read mark.
    expect(gate()).toBe(true)
  })

  it('filters to favorite messages when the header toggle is pressed (#634)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() },
        { id: 'msg2', content: 'second', type: 'regular', sender_id: 'user1', created_at: '2026-10-05T10:01:00Z' }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['msg2']),
      favoriteMessages: [],
      isFavorite: (id: string) => id === 'msg2',
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByText('first')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Show favorites only' })
    fireEvent.click(toggle)
    expect(screen.queryByText('first')).not.toBeInTheDocument()
    expect(screen.getByText('second')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the favorites empty state when no loaded message is a favorite (#634)', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByText('No favorite messages yet. Star a message to find it here.')).toBeInTheDocument()
  })

  it('keeps a failed dice roll visible in the Favorites view so it can be retried (#799)', () => {
    const retryMessage = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' },
        {
          id: 'cr-1',
          content: 'Rolling `1d20`',
          type: 'dice_roll',
          sender_id: 'user1',
          whisper_to: null,
          pending: true,
          error: 'Roll was not confirmed. Tap retry to reroll.',
          roll_dc: null,
          roll_success: null,
          created_at: '2026-10-05T10:01:00Z'
        }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      retryMessage,
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))

    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retryMessage).toHaveBeenCalledWith('cr-1')
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
    expect(screen.queryByText('No favorite messages yet. Star a message to find it here.')).not.toBeInTheDocument()
  })

  it('does not show another player\u2019s pending message in the Favorites view (#799)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' },
        {
          id: 'cr-2',
          content: 'Rolling `1d20`',
          type: 'dice_roll',
          sender_id: 'user2',
          whisper_to: null,
          pending: true,
          error: 'Roll was not confirmed. Tap retry to reroll.',
          roll_dc: null,
          roll_success: null,
          created_at: '2026-10-05T10:01:00Z'
        }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      retryMessage: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))

    expect(screen.queryByText(/Failed to send:/)).not.toBeInTheDocument()
    expect(screen.getByText('No favorite messages yet. Star a message to find it here.')).toBeInTheDocument()
  })

  it('keeps a failed plain message visible in the Favorites view (#799)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        {
          id: 'cr-3',
          content: 'my unsent message',
          type: 'regular',
          sender_id: 'user1',
          whisper_to: null,
          pending: true,
          error: 'Message was not confirmed. Tap retry to resend.',
          created_at: '2026-10-05T10:01:00Z'
        }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      retryMessage: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))

    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('toggles a message favorite from its action (#634)', () => {
    const toggleFavorite = vi.fn()
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite,
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Favorite'))
    expect(toggleFavorite).toHaveBeenCalledWith('msg1')
  })

  it('shows favorites outside the loaded window without paging (#672)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found'),
      hasMore: true,
      loadingOlder: false,
      loadOlder: vi.fn()
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['old1']),
      favoriteMessages: [
        { id: 'old1', content: 'ancient', type: 'regular', sender_id: 'user1', created_at: '2026-01-01T00:00:00Z' }
      ],
      isFavorite: (id: string) => id === 'old1',
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByText('ancient')).toBeInTheDocument()
    expect(screen.queryByText('first')).not.toBeInTheDocument()
    expect(screen.queryByText('Load older messages')).not.toBeInTheDocument()
  })

  it('shows a loading state while favorites load (#672)', () => {
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: true,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByTestId('favorites-loading')).toBeInTheDocument()
    expect(screen.queryByText('No favorite messages yet. Star a message to find it here.')).not.toBeInTheDocument()
  })

  it('retries the favorites fetch from the empty error state (#672)', () => {
    const refetch = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: new Error('down'),
      refetch
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByText('Could not load messages.')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Retry'))
    expect(refetch).toHaveBeenCalled()
  })

  it('patches the favorites snapshot when a favorite is edited (#672)', async () => {
    const editMessage = vi.fn().mockResolvedValue(undefined)
    const patchFavoriteMessage = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage,
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['msg1']),
      favoriteMessages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }
      ],
      isFavorite: () => true,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage,
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    fireEvent.click(screen.getByLabelText('Edit'))
    fireEvent.change(screen.getByDisplayValue('first'), { target: { value: 'first edited' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => {
      expect(editMessage).toHaveBeenCalledWith('msg1', 'first edited')
      expect(patchFavoriteMessage).toHaveBeenCalledWith('msg1', { content: 'first edited', is_edited: true })
    })
  })

  it('patches the favorites snapshot when a favorite is deleted (#672)', async () => {
    const deleteMessage = vi.fn().mockResolvedValue(undefined)
    const patchFavoriteMessage = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage,
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['msg1']),
      favoriteMessages: [
        { id: 'msg1', content: 'first', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }
      ],
      isFavorite: () => true,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage,
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    fireEvent.click(screen.getByLabelText('Delete'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(deleteMessage).toHaveBeenCalledWith('msg1')
      expect(patchFavoriteMessage).toHaveBeenCalledWith('msg1', { is_deleted: true })
    })
  })

  it('shows an error toast when saving a favorite fails (#672)', async () => {
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite: vi.fn().mockRejectedValue(new Error('db down')),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Favorite'))
    await waitFor(() => {
      expect(screen.getByText('Could not save favorite. Please try again.')).toBeInTheDocument()
    })
  })

  it('shows an error toast when removing a favorite fails (#672)', async () => {
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['msg1']),
      favoriteMessages: [],
      isFavorite: () => true,
      toggleFavorite: vi.fn().mockRejectedValue(new Error('db down')),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Unfavorite'))
    await waitFor(() => {
      expect(screen.getByText('Could not remove favorite. Please try again.')).toBeInTheDocument()
    })
  })

  it('truncates a long channel name without pushing header controls off-screen', () => {
    // Regression test for #369: the header name container must allow its
    // truncate class to shrink, otherwise an 80-char name (the DB max) pushes
    // the header tool buttons out of the viewport.
    const longName = 'A'.repeat(80)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: longName },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const heading = screen.getByRole('heading', { level: 2, name: longName })
    expect(heading).toHaveClass('truncate')

    // The flex container holding the back link + name must be shrinkable so
    // the truncate can engage and the tool buttons stay on screen.
    const nameContainer = heading.parentElement as HTMLElement
    expect(nameContainer).toHaveClass('min-w-0')

    // Header controls remain rendered and accessible.
    expect(screen.getByRole('button', { name: 'Toggle sidebar menu' })).toBeInTheDocument()
    // #642: the toggle cancels its own p-2 so its glyph lines up with the back
    // arrow on the left instead of sitting 8px further in.
    expect(screen.getByRole('button', { name: 'Toggle sidebar menu' })).toHaveClass('-mr-2')
    // Search + roll history moved into the sidebar menu (issue #382).
    expect(screen.queryByRole('button', { name: 'Search messages' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Roll history' })).not.toBeInTheDocument()
  })

  it('toggles help modal', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.queryByRole('dialog', { name: 'Channel help' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Help'))
    expect(screen.getByRole('dialog', { name: 'Channel help' })).toBeInTheDocument()
  })

  it('handles jump to message', () => {    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('Search'))
    
    // Clicking jump calls handleJumpToMessage which sets highlightMessageId
    // We mock SearchModal, so we just check it doesn't crash and closes modal
    fireEvent.click(screen.getByText('Jump to msg1'))
    
    // Modal should close
    expect(screen.queryByTestId('search-modal')).not.toBeInTheDocument()
  })

  it('highlights the search result after loading its history (#455)', async () => {
    const jumpToMessage = vi.fn().mockResolvedValue('found')
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage
    } as any)

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.click(screen.getByText('Jump to msg1'))

    // The jump target is loaded (history pages may be fetched first) and the
    // message is highlighted once it's in the window.
    await waitFor(() => {
      expect(jumpToMessage).toHaveBeenCalledWith('msg1')
    })
    await waitFor(() => {
      expect(container.querySelector('.bg-yellow-50')).toBeInTheDocument()
    })
  })

  it('shows a toast when the jump target cannot be loaded (#455)', async () => {
    const jumpToMessage = vi.fn().mockResolvedValue('missing')
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage
    } as any)

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.click(screen.getByText('Jump to msg1'))

    expect(await screen.findByText('That message is no longer available.')).toBeInTheDocument()
    // No highlight when the target isn't available.
    expect(container.querySelector('.bg-yellow-50')).not.toBeInTheDocument()
  })

  it('shows a retryable toast when the jump history fetch fails (#455)', async () => {
    // 'error' (fetch failure) must read differently from 'missing' (deleted
    // target) so a flaky network doesn't imply the message is gone.
    const jumpToMessage = vi.fn().mockResolvedValue('error')
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.click(screen.getByText('Jump to msg1'))

    expect(await screen.findByText('Could not load that message. Try again.')).toBeInTheDocument()
  })

  it('renders header-first loading state with message skeletons', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: null,
      members: [],
      loading: true,
      error: null,
      isGM: false,
      myMemberInfo: undefined,
      refetch: vi.fn()
    } as any)

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    // Progressive paint: header (with back link + skeleton name) is present
    // while loading, plus 3 skeleton message bubbles — no blank screen.
    expect(screen.getByRole('link', { name: 'Back to Lobby' })).toBeInTheDocument()
    expect(screen.getByTestId('channel-name-skeleton')).toBeInTheDocument()
    expect(screen.getByTestId('message-skeletons')).toBeInTheDocument()
    expect(screen.getByTestId('message-skeletons').children).toHaveLength(3)
    expect(container.querySelector('.animate-spin')).not.toBeInTheDocument()
  })

  it('shows the real channel name in the header while only messages are loading', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Cached Channel', gm_id: 'user1', is_archived: false, game_system: 'generic' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      refetch: vi.fn()
    } as any)
    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: true,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByText('Cached Channel')).toBeInTheDocument()
    expect(screen.getByTestId('message-skeletons')).toBeInTheDocument()
    expect(screen.queryByTestId('channel-name-skeleton')).not.toBeInTheDocument()
  })

  it('opens search and roll history from the sidebar menu', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(screen.getByTestId('search-modal')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Close Search'))

    fireEvent.click(screen.getByRole('button', { name: 'Rolls' }))
    expect(screen.getByRole('dialog', { name: 'Roll History' })).toBeInTheDocument()
  })

  it('floats the dice roller bottom-left and rolls from it (#629)', () => {
    const sendDiceRoll = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll,
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    // The roller now lives outside the composer's options sub-menu.
    expect(screen.getByTestId('dice-roller-fab')).toBeInTheDocument()
    expect(screen.queryByText('Roll Dice')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open dice roller' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add d20' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(sendDiceRoll).toHaveBeenCalledWith('1d20', undefined)
  })

  it('hides the floating dice roller in archived channels', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Archived', is_archived: true },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.queryByTestId('dice-roller-fab')).not.toBeInTheDocument()
  })

  it('groups sidebar tools into Table and GM Tools sections for players', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const menu = screen.getByTestId('sidebar-menu')
    expect(screen.getByText('Table')).toBeInTheDocument()
    expect(screen.queryByText('GM Tools')).not.toBeInTheDocument()
    expect(menu).toHaveTextContent('Rolls')
    expect(menu).toHaveTextContent('Search')
    expect(menu).not.toHaveTextContent('Settings')
  })

  it('shows the Notes section with character and party notes to players', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const menu = screen.getByTestId('sidebar-menu')
    expect(menu).toHaveTextContent('Notes')
    expect(within(menu).getByTestId('sidebar-menu-notes')).toHaveTextContent('Character Notes')
    expect(within(menu).getByTestId('sidebar-menu-notes')).toHaveTextContent('Party Notes')
    expect(within(menu).getByTestId('sidebar-menu-notes')).not.toHaveTextContent('GM Notes')

    fireEvent.click(screen.getByText('Party Notes'))
    expect(screen.getByTestId('campaign-notes-modal')).toHaveAttribute('data-scope', 'party')
  })

  it('shows GM Notes to the GM and opens the GM scope', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'user1', is_archived: false, game_system: 'generic' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1', id: 'm1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const menu = screen.getByTestId('sidebar-menu-notes')
    expect(menu).toHaveTextContent('GM Notes')

    fireEvent.click(screen.getByText('GM Notes'))
    expect(screen.getByTestId('campaign-notes-modal')).toHaveAttribute('data-scope', 'gm')
  })

  it('opens notes read-only on an archived campaign', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', is_archived: true },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('Character Notes'))
    expect(screen.getByTestId('campaign-notes-modal')).toHaveAttribute('data-readonly', 'true')
  })

  it('shows the GM Tools section for the GM', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'user1', is_archived: false, game_system: 'generic' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1', id: 'm1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByText('GM Tools')).toBeInTheDocument()
    const menu = screen.getByTestId('sidebar-menu')
    expect(menu).toHaveTextContent('NPCs')
    expect(menu).toHaveTextContent('Active Player')
    expect(menu).toHaveTextContent('Settings')
  })

  it('badges the Settings button with the pending join request count', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'user1', is_archived: false, game_system: 'generic' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1', id: 'm1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)
    vi.mocked(usePendingJoinRequests).mockReturnValue({
      requests: [
        { id: 'r1', channel_id: 'c1', user_id: 'u1', character_name: 'Aria', status: 'pending', created_at: '2026-10-15T09:00:00Z' },
        { id: 'r2', channel_id: 'c1', user_id: 'u2', character_name: 'Hero', status: 'pending', created_at: '2026-10-15T10:00:00Z' },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      decide: vi.fn(),
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const badges = screen.getAllByRole('img', { name: '2 pending join requests' })
    // One on the channel menu icon, visible before the sidebar is opened (#722),
    // one on the Settings row inside it.
    expect(badges).toHaveLength(2)
    // The count is part of the toggle's accessible name: an aria-label replaces
    // the button's contents, so the badge alone is not announced.
    const toggle = screen.getByRole('button', { name: 'Toggle sidebar menu, 2 pending join requests' })
    expect(within(toggle).getByRole('img', { name: '2 pending join requests' })).toHaveTextContent('2')
    expect(within(screen.getByTestId('sidebar-menu')).getByRole('img', { name: '2 pending join requests' })).toHaveTextContent('2')
  })

  it('shows no join request badge without pending applications', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'user1', is_archived: false, game_system: 'generic' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1', id: 'm1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.queryByRole('img', { name: /pending join request/ })).not.toBeInTheDocument()
    // Neither the menu icon nor the Settings row carries a count.
    expect(within(screen.getByRole('button', { name: 'Toggle sidebar menu' })).queryByRole('img')).not.toBeInTheDocument()
  })

  it('does not query join requests for a non-GM', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'someone-else', is_archived: false, game_system: 'generic' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1', id: 'm1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    // The badge and the queue are GM-only, so the fetch is skipped entirely.
    expect(usePendingJoinRequests).toHaveBeenCalledWith(undefined)
  })

  it('does not crash when the loading render transitions to loaded (stable hook order)', () => {
    const shared = { isLoading: true }
    const channel = {
      id: 'c1',
      name: 'Hooked Channel',
      gm_id: 'user1',
      avatar_url: null,
      is_archived: false,
      game_system: 'generic',
      status_text: null
    }
    vi.mocked(useChannel).mockImplementation(() => ({
      channel: shared.isLoading ? null : channel,
      members: [],
      loading: shared.isLoading,
      error: null,
      isGM: !shared.isLoading,
      myMemberInfo: undefined,
      gmOnlyResourcesUrl: null,
      lastReadAt: null,
      refetch: vi.fn()
    }) as any)
    vi.mocked(useMessages).mockImplementation(() => ({
      messages: [],
      reactions: {},
      loading: shared.isLoading,
      error: null,
      hasMore: false,
      loadingOlder: false,
      loadOlder: vi.fn(),
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn(),
      removeReaction: vi.fn(),
      retryMessage: vi.fn(),
      removePendingMessage: vi.fn()
    }) as any)

    function Harness() {
      const [isLoading, setIsLoading] = useState(true)
      shared.isLoading = isLoading
      return (
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
          <button type="button" onClick={() => setIsLoading(false)}>finish loading</button>
        </ToastProvider>
      )
    }

    render(<Harness />)
    expect(document.querySelector('[data-testid="message-skeletons"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="channel-name-skeleton"]')).not.toBeNull()

    // A hook-count mismatch between the loading and loaded renders would throw
    // here (it crashed the whole channel page on every cold load before the fix).
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'finish loading' })) })
    expect(document.querySelector('[data-testid="message-skeletons"]')).toBeNull()
    expect(screen.getByText('Hooked Channel')).toBeInTheDocument()
  })

  it('renders an error screen with retry instead of redirecting', () => {
    const refetch = vi.fn()
    vi.mocked(useChannel).mockReturnValue({
      channel: null,
      members: [],
      loading: false,
      error: new Error('Error'),
      isGM: false,
      myMemberInfo: undefined,
      refetch
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByText(/Could not load this channel/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('renders a banner when messages fail to load', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: false,
      error: new Error('Failed to fetch messages'),
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/Failed to load messages/)
  })

  it('sizes the messages-error Retry button to a 44px touch target', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: false,
      error: new Error('Failed to fetch messages'),
      retrying: false,
      refresh: vi.fn(),
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const retry = screen.getByRole('button', { name: 'Retry loading messages' })
    // Literal touch-target requirement (UX audit): the alert-bar Retry was a
    // ~26px text link; asserted literally so a sizing regression fails here.
    expect(retry.className).toContain('min-h-11')
  })

  it('projects channel member attributes so ability checks reuse the stored modifier', async () => {
    const mockSendDiceRoll = vi.fn()
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: '[STR Check](check:STR)', type: 'regular', sender_id: 'user1', created_at: new Date().toISOString() }],
      reactions: {},
      loading: false,
      error: null,
      hasMore: false,
      loadingOlder: false,
      loadOlder: vi.fn(),
      sendMessage: vi.fn(),
      sendDiceRoll: mockSendDiceRoll,
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', gm_id: 'gm1', game_system: 'shadowdark' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero', attributes: { STR: 3 } }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const checkBtn = await screen.findByRole('button', { name: /STR Check/ })
    fireEvent.click(checkBtn)

    // The projected member carries the STR:3 attribute, so the check sheet
    // pre-fills the modifier from the profile and rolls with it.
    expect(screen.getByLabelText('Modifier')).toHaveValue('3')
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockSendDiceRoll).toHaveBeenCalledWith('1d20+3', 'msg1', undefined, undefined)
  })

  it('shows an archived banner and hides the composer for archived channels', async () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', is_archived: true, game_system: 'none' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(await screen.findByText(/archived and read-only/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Scene Description')).not.toBeInTheDocument()
  })

  it('keeps the Channel Media panel browse-only for an archived channel', async () => {
    const fromSpy = vi.spyOn(supabase.storage, 'from').mockReturnValue({
      list: vi.fn().mockResolvedValue({ data: [{ name: 'a.jpg' }], error: null }),
      createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://signed/a.jpg' }, error: null }),
    } as any)

    try {
      vi.mocked(useChannel).mockReturnValue({
        channel: { id: 'c1', name: 'Test Channel', is_archived: true, game_system: 'none' },
        members: [],
        loading: false,
        error: null,
        isGM: true,
        myMemberInfo: { user_id: 'user1' },
        gmOnlyResourcesUrl: null,
        refetch: vi.fn()
      } as any)

      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      fireEvent.click(screen.getByRole('button', { name: 'Channel Media' }))
      expect(await screen.findByRole('dialog', { name: 'Channel Media' })).toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Insert/ })).not.toBeInTheDocument()
    } finally {
      fromSpy.mockRestore()
    }
  })

  it('renders new messages divider from myMemberInfo.last_read_at', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1', last_read_at: '2023-01-01T12:00:00Z' },
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'old', content: 'old', type: 'regular', sender_id: 'other', created_at: '2023-01-01T10:00:00Z' },
        { id: 'new', content: 'new', type: 'regular', sender_id: 'other', created_at: '2023-01-01T15:00:00Z' }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByTestId('new-messages-divider')).toBeInTheDocument()
  })

  it('keeps the new messages divider when last_read_at echo races the open (regression #213)', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      lastReadAt: '2023-01-01T12:00:00Z',
      myMemberInfo: { user_id: 'user1', last_read_at: '2023-01-01T18:00:00Z' },
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'old', content: 'old', type: 'regular', sender_id: 'other', created_at: '2023-01-01T10:00:00Z' },
        { id: 'new', content: 'new', type: 'regular', sender_id: 'other', created_at: '2023-01-01T15:00:00Z' }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByTestId('new-messages-divider')).toBeInTheDocument()
  })

  it('does not render new messages divider when the user sends their own message', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1', last_read_at: '2023-01-01T12:00:00Z' },
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [
        { id: 'old', content: 'old', type: 'regular', sender_id: 'other', created_at: '2023-01-01T10:00:00Z' },
        { id: 'mine', content: 'mine', type: 'regular', sender_id: 'user1', created_at: '2023-01-01T15:00:00Z' }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.queryByTestId('new-messages-divider')).not.toBeInTheDocument()
  })

  it('toggles settings modal for GM', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1', character_name: 'Hero' },
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('Settings'))
    expect(screen.getByText('Channel Settings')).toBeInTheDocument()
  })

  it('toggles rolls modal', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('Rolls'))
    expect(screen.getByText('Roll History')).toBeInTheDocument()
  })

  it('renders sidebar grouped into Table first, then GM Tools', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', map_url: 'https://map.com', resources_url: 'https://res.com' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: 'https://gm-secret.com',
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())
      .filter(Boolean)

    // Table section (everyone) comes first, GM Tools (GM-only) after.
    expect(items).toEqual([
      'Map',
      'Rolls',
      'Search',
      'Notifications',
      'Resources',
      'Safety Tools',
      'Channel Media',
      'Help',
      'Character Notes',
      'Party Notes',
      'GM Notes',
      'GM Resources',
      'NPCs',
      'Rooms',
      'Active Player',
      'Settings'
    ])
    expect(screen.getByText('Table')).toBeInTheDocument()
    expect(screen.getByText('Notes')).toBeInTheDocument()
    expect(screen.getByText('GM Tools')).toBeInTheDocument()
  })

  it('does not show Settings or GM Resources in sidebar for non-GM', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: 'https://gm-secret.com',
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())

    expect(items).toContain('Notifications')
    expect(items).not.toContain('Settings')
    expect(items).not.toContain('GM Resources')
  })

  it('opens the Channel Media panel for players as browse-only', async () => {
    const fromSpy = vi.spyOn(supabase.storage, 'from').mockReturnValue({
      list: vi.fn().mockResolvedValue({
        data: [{ name: 'a.jpg' }],
        error: null,
      }),
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://signed/a.jpg' },
        error: null,
      }),
    } as any)

    try {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      fireEvent.click(screen.getByRole('button', { name: 'Channel Media' }))
      expect(await screen.findByRole('dialog', { name: 'Channel Media' })).toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Insert/ })).not.toBeInTheDocument()
    } finally {
      fromSpy.mockRestore()
    }
  })

  it('lets a GM insert media panel selections into the composer', async () => {
    const fromSpy = vi.spyOn(supabase.storage, 'from').mockReturnValue({
      list: vi.fn().mockResolvedValue({
        data: [{ name: 'a.jpg' }, { name: 'b.jpg' }],
        error: null,
      }),
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://signed/a.jpg' },
        error: null,
      }),
    } as any)

    try {
      vi.mocked(useChannel).mockReturnValue({
        channel: { id: 'c1', name: 'Test Channel' },
        members: [],
        loading: false,
        error: null,
        isGM: true,
        myMemberInfo: { user_id: 'user1' },
        gmOnlyResourcesUrl: null,
        refetch: vi.fn()
      } as any)

      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      fireEvent.click(screen.getByRole('button', { name: 'Channel Media' }))
      const checkboxes = await screen.findAllByRole('checkbox')
      fireEvent.click(checkboxes[0])
      fireEvent.click(screen.getByRole('button', { name: 'Insert (1)' }))

      await waitFor(() => {
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('![](c1/message/a.jpg)\n')
      })
      expect(screen.queryByRole('dialog', { name: 'Channel Media' })).not.toBeInTheDocument()
    } finally {
      fromSpy.mockRestore()
    }
  })

  it('shows the NPCs sidebar item and opens the management modal for GMs', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())

    expect(items).toContain('NPCs')
    fireEvent.click(screen.getByText('NPCs'))
    expect(screen.getByRole('dialog', { name: 'Manage NPCs' })).toBeInTheDocument()
  })

  it('applies dark-mode classes to the NPCs sidebar item', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const npcBtn = Array.from(screen.getByTestId('sidebar-menu').querySelectorAll('button'))
      .find(b => b.textContent?.trim() === 'NPCs')!
    expect(npcBtn).toHaveClass('text-surface-700', 'dark:text-surface-300', 'dark:hover:bg-surface-700')
  })

  it('does not show the NPCs sidebar item for non-GMs', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())

    expect(items).not.toContain('NPCs')
  })

  it('shows the Active Player sidebar item and opens the modal for GMs', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'u2', character_name: 'Hero', is_active_player: false }],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())

    expect(items).toContain('Active Player')
    fireEvent.click(screen.getByText('Active Player'))
    expect(screen.getByRole('dialog', { name: 'Active Player' })).toBeInTheDocument()
  })

  it('does not show the Active Player sidebar item for non-GMs', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const sidebar = screen.getByTestId('sidebar-menu')
    const items = Array.from(sidebar.querySelectorAll('a, button'))
      .map(el => el.textContent?.trim())

    expect(items).not.toContain('Active Player')
  })

  it('shows GM Resources link to GM when set', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [],
      loading: false,
      error: null,
      isGM: true,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: 'https://gm-secret.com',
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const link = screen.getByText('GM Resources')
    expect(link).toHaveAttribute('href', 'https://gm-secret.com')
  })

  it('shows access-removed state when the current user is blocked', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: null,
      members: [{ user_id: 'user1', is_blocked: true, character_name: 'Hero' }],
      loading: false,
      error: new Error('RLS blocked'),
      isGM: false,
      myMemberInfo: { user_id: 'user1', is_blocked: true },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByText('Access Removed')).toBeInTheDocument()
    expect(screen.queryByTestId('sidebar-menu')).not.toBeInTheDocument()
  })

  it('starts a reply from a message and sends reply_to', async () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Reply'))
    expect(screen.getByText(/Replying to Hero/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Message' }), { target: { value: 'my reply' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(useMessagesMock().sendMessage).toHaveBeenCalledWith(expect.objectContaining({ reply_to: 'msg1', content: 'my reply' }))
    })
    // Reply bar clears after send
    await waitFor(() => {
      expect(screen.queryByText(/Replying to Hero/)).not.toBeInTheDocument()
    })
  })

  it('cancels a reply and clears the reply bar', async () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Reply'))
    fireEvent.click(screen.getByLabelText('Cancel reply'))
    expect(screen.queryByText(/Replying to Hero/)).not.toBeInTheDocument()
  })

  it('adds a reaction when not already reacted', async () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: { msg1: [{ emoji: '👍', count: 1, hasReacted: false, userIds: ['u2'] }] },
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      toggleReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Reactions'))
    fireEvent.click(screen.getByRole('button', { name: 'React with 👍' }))
    await waitFor(() => {
      expect(useMessagesMock().toggleReaction).toHaveBeenCalledWith('msg1', '👍')
    })
  })

  it('removes a reaction when already reacted', async () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: { msg1: [{ emoji: '👍', count: 1, hasReacted: true, userIds: ['user1'] }] },
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      toggleReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Reactions'))
    fireEvent.click(screen.getByRole('button', { name: 'React with 👍' }))
    await waitFor(() => {
      expect(useMessagesMock().toggleReaction).toHaveBeenCalledWith('msg1', '👍')
    })
  })

  it('renders the channel avatar in the header when set', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', avatar_url: 'https://img/av.jpg' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      refetch: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const avatar = screen.getByTestId('channel-header-avatar')
    expect(avatar.tagName).toBe('IMG')
    expect(avatar).toHaveAttribute('src', 'https://img/av.jpg')
  })

  it('falls back to the channel initial in the header when no avatar is set', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    const avatar = screen.getByTestId('channel-header-avatar')
    expect(avatar.tagName).toBe('DIV')
    expect(avatar).toHaveTextContent('T')
  })

  it('shows the X-Card alert banner for the GM and dismisses it', () => {
    const mockDismiss = vi.fn()
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: true,
      alertCount: 2,
      dismissAlert: mockDismiss,
      triggerXCard: vi.fn()
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/X-Card triggered \(2\)\./)
    const dismiss = screen.getByLabelText('Dismiss X-Card alert')
    // Literal touch-target requirement (UX-1): 24px ✕ expanded to 44px via
    // invisible pseudo padding.
    expect(dismiss.className).toContain('after:-inset-2.5')
    fireEvent.click(dismiss)
    expect(mockDismiss).toHaveBeenCalled()
  })

  it('does not show the X-Card alert banner when inactive', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('dismisses the channel notifications once the channel is read', async () => {
    let onRead: (() => void) | undefined
    vi.mocked(useChannel).mockImplementation((_id: string | undefined, cb?: () => void) => {
      onRead = cb
      return {
        channel: { id: 'c1', name: 'Test Channel' },
        members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
        loading: false,
        error: null,
        isGM: false,
        myMemberInfo: { user_id: 'user1' },
        refetch: vi.fn()
      } as any
    })

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    await screen.findByText('Test Channel')
    act(() => onRead?.())

    await waitFor(() => {
      expect(notifyChannelRead).toHaveBeenCalledWith('c1', 'user1', true, null)
    })
  })

  it('refreshes the badge on a non-live re-read but not on a live message read (#502)', async () => {
    let onRead: ((live?: boolean) => void) | undefined
    vi.mocked(useChannel).mockImplementation((_id: string | undefined, cb?: (live?: boolean) => void) => {
      onRead = cb
      return {
        channel: { id: 'c1', name: 'Test Channel' },
        members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
        loading: false,
        error: null,
        isGM: false,
        myMemberInfo: { user_id: 'user1' },
        refetch: vi.fn()
      } as any
    })

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    await screen.findByText('Test Channel')

    // First read of the visit: notifications dismissed, no separate refresh.
    act(() => onRead?.())
    await waitFor(() => expect(notifyChannelRead).toHaveBeenCalled())

    // Return-to-foreground read: badge refreshed.
    act(() => onRead?.(false))
    await waitFor(() => expect(refreshAppBadge).toHaveBeenCalledWith('user1', true))

    // Live message read: total unchanged, so no extra unread fetch.
    vi.mocked(refreshAppBadge).mockClear()
    act(() => onRead?.(true))
    expect(refreshAppBadge).not.toHaveBeenCalled()
  })

  it('replaces the channel entry when returning to lobby so back does not re-enter the channel', () => {
    function BackProbe() {
      const navigate = useNavigate()
      return (
        <button type="button" onClick={() => navigate(-1)} data-testid="back-probe">
          back
        </button>
      )
    }

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
            <Route path="/" element={<BackProbe />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByLabelText('Back to Lobby'))
    expect(screen.getByTestId('back-probe')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('back-probe'))
    expect(screen.getByTestId('back-probe')).toBeInTheDocument()
  })

  describe('edge-swipe sidebar', () => {
    const swipe = (type: 'touchstart' | 'touchend', x: number, y = 200) => {
      const event = new Event(type, { bubbles: true }) as unknown as TouchEvent
      Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: y }] })
      act(() => {
        window.dispatchEvent(event)
      })
    }

    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    })

    it('opens the sidebar from a right-edge swipe', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      // Closed: sidebar translated off-screen, no overlay.
      expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()

      swipe('touchstart', 380)
      swipe('touchend', 260)

      expect(screen.getByTestId('sidebar-overlay')).toBeInTheDocument()
    })

    it('gates the drawer slide transition behind motion-reduce (UX-6)', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 380)
      swipe('touchend', 260)

      const sidebar = screen.getByTestId('sidebar-menu').parentElement as HTMLElement
      expect(sidebar.className).toContain('motion-reduce:transition-none')
    })

    it('hides the overlay from the a11y tree and traps focus in the sidebar (UX-4)', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 380)
      swipe('touchend', 260)

      // Backdrop is a convenience click target only: hidden from the a11y
      // tree, not a focusable role="button".
      const overlay = screen.getByTestId('sidebar-overlay')
      expect(overlay).toHaveAttribute('aria-hidden', 'true')
      expect(overlay).not.toHaveAttribute('role')
      expect(overlay).not.toHaveAttribute('tabindex')

      // The trap moves focus into the sidebar on open and Tab wraps back
      // inside instead of escaping to the page behind the overlay.
      const sidebar = screen.getByTestId('sidebar-menu').parentElement as HTMLElement
      expect(sidebar).toContainElement(document.activeElement as HTMLElement)
      screen.getByRole('button', { name: 'Help' }).focus()
      fireEvent.keyDown(window, { key: 'Tab' })
      expect(sidebar).toContainElement(document.activeElement as HTMLElement)
    })

    it('does not trap focus on desktop viewports while the mobile flag is open (review fix)', () => {
      // Desktop sidebar is persistent inline (lg:), not an overlay — the trap
      // must disable there even if showMobileSidebar stayed set across a
      // resize. Stub the lg breakpoint as matching (the suite default is
      // non-matching).
      const originalMatchMedia = window.matchMedia
      window.matchMedia = ((query: string) => ({
        matches: query === '(min-width: 1024px)',
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      })) as any
      try {
        render(
          <ToastProvider>
            <MemoryRouter initialEntries={['/channel/c1']}>
              <Routes>
                <Route path="/channel/:id" element={<ChannelView />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        )

        swipe('touchstart', 380)
        swipe('touchend', 260)

        // Trap disabled on desktop: opening the drawer does not yank focus
        // into the sidebar (it is inline page content there).
        const sidebar = screen.getByTestId('sidebar-menu').parentElement as HTMLElement
        expect(sidebar).not.toContainElement(document.activeElement as HTMLElement)
        // And Tab is not redirected/wrapped by the trap: focusing the last
        // item and pressing Tab leaves focus where it was (jsdom no-op),
        // whereas an engaged trap would wrap it back to the first item.
        const items = sidebar.querySelectorAll<HTMLElement>('a, button')
        const last = items[items.length - 1]
        last.focus()
        fireEvent.keyDown(window, { key: 'Tab' })
        expect(document.activeElement).toBe(last)
      } finally {
        window.matchMedia = originalMatchMedia
      }
    })

    it('closes the sidebar via the dedicated close button (issue #511)', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 380)
      swipe('touchend', 260)
      expect(screen.getByTestId('sidebar-overlay')).toBeInTheDocument()
      expect(screen.getByTestId('sidebar-close')).toBeInTheDocument()

      fireEvent.click(screen.getByTestId('sidebar-close'))
      expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
    })

    it('tracks how the sidebar is opened and closed (issue #511)', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      // Open via right-edge swipe...
      swipe('touchstart', 380)
      swipe('touchend', 260)
      expect(trackEvent).toHaveBeenCalledWith('menu_open', { menu: 'sidebar', method: 'swipe' })

      // ...close via the dedicated close button...
      fireEvent.click(screen.getByTestId('sidebar-close'))
      expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'sidebar', method: 'button' })

      // ...reopen via the header toggle, close via backdrop tap.
      fireEvent.click(screen.getByRole('button', { name: 'Toggle sidebar menu' }))
      expect(trackEvent).toHaveBeenCalledWith('menu_open', { menu: 'sidebar', method: 'toggle' })

      fireEvent.click(screen.getByTestId('sidebar-overlay'))
      expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'sidebar', method: 'backdrop' })

      // Escape close without a stray event when nothing is open.
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(trackEvent).not.toHaveBeenCalledWith('menu_close', { menu: 'sidebar', method: 'escape' })

      // Rightward swipe closes (tracked) and toggling closed again is a no-op.
      fireEvent.click(screen.getByRole('button', { name: 'Toggle sidebar menu' }))
      swipe('touchstart', 100)
      swipe('touchend', 220)
      expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'sidebar', method: 'swipe' })

      fireEvent.click(screen.getByRole('button', { name: 'Toggle sidebar menu' }))
      // Close button click always reports its own method, never the opener's.
      fireEvent.click(screen.getByTestId('sidebar-close'))
      expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'sidebar', method: 'button' })
    })

    it('closes the sidebar on Escape', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 380)
      swipe('touchend', 260)
      expect(screen.getByTestId('sidebar-overlay')).toBeInTheDocument()

      fireEvent.keyDown(window, { key: 'Escape' })
      expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
    })

    it('closes the sidebar from a rightward swipe', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 380)
      swipe('touchend', 260)
      expect(screen.getByTestId('sidebar-overlay')).toBeInTheDocument()

      swipe('touchstart', 100)
      swipe('touchend', 220)
      expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
    })

    it('ignores swipes that start mid-screen', () => {
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/channel/c1']}>
            <Routes>
              <Route path="/channel/:id" element={<ChannelView />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      )

      swipe('touchstart', 100)
      swipe('touchend', -20)
      expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
    })
  })
})

describe('ChannelView whispers (#632)', () => {
  const renderChannel = () =>
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    )

  const channelWith = (overrides: Record<string, unknown> = {}) => ({
    channel: { id: 'c1', name: 'Test Channel' },
    members: [
      { id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero', is_blocked: false, profile: { display_name: 'Player One' } },
      { id: 'm2', user_id: 'user2', is_active_player: false, character_name: 'Sidekick', is_blocked: false, profile: { display_name: 'Player Two' } },
    ],
    loading: false,
    error: null,
    isGM: false,
    myMemberInfo: { user_id: 'user1' },
    gmOnlyResourcesUrl: null,
    refetch: vi.fn(),
    refreshMembers: vi.fn(),
    ...overrides,
  })

  // One row per visibility case: public, my own whisper, one whispered to me,
  // and one between two other players (RLS would hide it; the filter must too).
  const messages = [
    { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' },
    { id: 'mine', content: 'my whisper', type: 'regular', sender_id: 'user1', whisper_to: 'user2', created_at: '2026-10-05T10:01:00Z' },
    { id: 'theirs', content: 'whisper to me', type: 'regular', sender_id: 'user2', whisper_to: 'user1', created_at: '2026-10-05T10:02:00Z' },
    { id: 'other', content: 'someone else whisper', type: 'regular', sender_id: 'user2', whisper_to: 'user3', created_at: '2026-10-05T10:03:00Z' },
  ]

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: false,
      retryCatchUp: vi.fn(),
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)
    vi.mocked(useChannel).mockReturnValue(channelWith() as any)
    vi.mocked(useMessages).mockReturnValue({
      messages,
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(),
      favoriteMessages: [],
      isFavorite: () => false,
      toggleFavorite: vi.fn(),
      patchFavoriteMessage: vi.fn(),
      loading: false,
      error: null,
      refetch: vi.fn()
    } as any)
  })

  it('filters the timeline to whispers the viewer is part of', () => {
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))

    expect(screen.getByText('my whisper')).toBeInTheDocument()
    expect(screen.getByText('whisper to me')).toBeInTheDocument()
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
    expect(screen.queryByText('someone else whisper')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show all messages' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('lets the GM see whispers between other players', () => {
    vi.mocked(useChannel).mockReturnValue(channelWith({ isGM: true, myMemberInfo: { user_id: 'gm1' } }) as any)
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))

    expect(screen.getByText('someone else whisper')).toBeInTheDocument()
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
  })

  it('shows the whispers empty state when the window holds none', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [messages[0]],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))

    expect(screen.getByText('No whispers here yet. Whispers you send or receive show up in this view.')).toBeInTheDocument()
  })

  it('keeps a failed dice roll visible in the Whispers view (#799)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        ...messages,
        {
          id: 'cr-4',
          content: 'Rolling `1d20`',
          type: 'dice_roll',
          sender_id: 'user1',
          whisper_to: null,
          pending: true,
          error: 'Roll was not confirmed. Tap retry to reroll.',
          roll_dc: null,
          roll_success: null,
          created_at: '2026-10-05T10:04:00Z'
        }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      retryMessage: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))

    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
    expect(screen.queryByText('No whispers here yet. Whispers you send or receive show up in this view.')).not.toBeInTheDocument()
  })

  it('does not show another player\u2019s pending roll in the Whispers view (#799)', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [
        ...messages,
        {
          id: 'cr-5',
          content: 'Rolling `1d20`',
          type: 'dice_roll',
          sender_id: 'user2',
          whisper_to: null,
          pending: true,
          error: 'Roll was not confirmed. Tap retry to reroll.',
          roll_dc: null,
          roll_success: null,
          created_at: '2026-10-05T10:04:00Z'
        }
      ],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      toggleReaction: vi.fn(),
      retryMessage: vi.fn(),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))

    expect(screen.queryByText(/Failed to send:/)).not.toBeInTheDocument()
    expect(screen.getByText('my whisper')).toBeInTheDocument()
  })

  it('keeps Favorites and Whispers mutually exclusive', () => {
    renderChannel()

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByRole('button', { name: 'Show all messages' })).toHaveAttribute('title', 'Favorites')

    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))
    const favoritesToggle = screen.getByRole('button', { name: 'Show favorites only' })
    expect(favoritesToggle).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    expect(screen.getByRole('button', { name: 'Show whispers only' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('queues a whisper from the player list menu', async () => {
    renderChannel()

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Whisper' }))

    expect(await screen.findByLabelText('Edit Whisper: Sidekick')).toBeInTheDocument()
  })

  it('hides the whisper shortcut when the room turns whispers off', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [{ id: 'r1', name: 'Quiet', visibility: 'all', allow_whispers: false }],
      archivedRooms: [],
      loading: false,
      error: null,
      create: vi.fn(),
      rename: vi.fn(),
      setArchived: vi.fn(),
      remove: vi.fn(),
      patchRoomStatus: vi.fn(),
      refetch: vi.fn(),
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1/sub/r1']}>
          <Routes>
            <Route path="/channel/:id/sub/:subId" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    )

    // Without whispers the row has no menu at all for a non-GM viewer, so the
    // shortcut is unreachable rather than present-but-broken.
    expect(screen.queryByTestId('menu-btn-m2')).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Whisper' })).not.toBeInTheDocument()
  })
})

describe('ChannelView edit-character deep link (#408)', () => {
  it('opens the character editor with the viewer member id from a check-link deep link', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel', game_system: 'shadowdark' },
      members: [{ id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero', attributes: {} }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1', character_name: 'Hero' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: '[DEX Check](check:DEX)', type: 'scene', sender_id: 'user1', created_at: new Date().toISOString() }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined)
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('DEX Check'))
    fireEvent.click(screen.getByText('Set it in your character sheet'))

    // The editor must open for the viewer's member row (id closed over by the
    // stable onEditCharacter callback — a regression here silently no-ops or
    // sets editingMemberId to undefined).
    expect(screen.getByLabelText('Character Name')).toHaveValue('Hero')
  })
})

describe('ChannelView history-gated read-mark (#412)', () => {
  const renderView = () =>
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: false,
      retryCatchUp: vi.fn(),
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)
  })

  afterEach(() => {
    // Tests overriding visibilityState define it as an own property; delete
    // restores the jsdom prototype getter for later suites.
    delete (document as unknown as Record<string, unknown>).visibilityState
  })

  const baseChannelMock = (overrides: Record<string, unknown> = {}) => ({
    channel: { id: 'c1', name: 'Test Channel' },
    members: [{ id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
    loading: false,
    error: null,
    isGM: false,
    myMemberInfo: { id: 'm1', user_id: 'user1' },
    gmOnlyResourcesUrl: null,
    lastReadAt: null,
    markRead: vi.fn(),
    refetch: vi.fn(),
    ...overrides
  })

  const baseMessagesMock = (overrides: Record<string, unknown> = {}) => ({
    messages: [],
    reactions: {},
    loading: false,
    error: null,
    hasMore: false,
    loadingOlder: false,
    retrying: false,
    sendMessage: vi.fn(),
    editMessage: vi.fn(),
    deleteMessage: vi.fn(),
    sendDiceRoll: vi.fn(),
    addReaction: vi.fn(),
    removeReaction: vi.fn(),
    retryMessage: vi.fn(),
    removePendingMessage: vi.fn(),
    refresh: vi.fn().mockResolvedValue(undefined),
    loadOlder: vi.fn(),
    ...overrides
  })

  it('opens the read-mark gate only after useMessages reports a successful load', () => {
    let onLoadedArg: (() => void) | undefined
    let gateArg: (() => boolean) | undefined
    vi.mocked(useChannel).mockImplementation(((_id: unknown, _onRead: unknown, canMarkRead: () => boolean) => {
      gateArg = canMarkRead
      return baseChannelMock()
    }) as any)
    vi.mocked(useMessages).mockImplementation(((_id: unknown, _subId: unknown, onLoaded: () => void) => {
      onLoadedArg = onLoaded
      return baseMessagesMock({ messages: [{ id: 'msg1', content: 'hi', type: 'regular', sender_id: 'user1' }] })
    }) as any)

    renderView()

    expect(typeof onLoadedArg).toBe('function')
    expect(typeof gateArg).toBe('function')
    expect(gateArg?.()).toBe(false)

    // History loads: the shared gate opens for useChannel's read-mark paths.
    act(() => { onLoadedArg?.() })
    expect(gateArg?.()).toBe(true)
  })

  it('fires the deferred read-mark once history loads', () => {
    let onLoadedArg: (() => void) | undefined
    const markRead = vi.fn()
    vi.mocked(useChannel).mockImplementation((() => baseChannelMock({ markRead })) as any)
    vi.mocked(useMessages).mockImplementation(((_id: unknown, _subId: unknown, onLoaded: () => void) => {
      onLoadedArg = onLoaded
      return baseMessagesMock({ messages: [{ id: 'msg1', content: 'hi', type: 'regular', sender_id: 'user1' }] })
    }) as any)

    renderView()

    // No history: no read-mark. (The gate is still closed, so even a direct
    // markRead exposure would stay inert — the deferred trigger below is the
    // only path that fires once the gate opens.)
    expect(markRead).not.toHaveBeenCalled()

    act(() => { onLoadedArg?.() })
    expect(markRead).toHaveBeenCalledTimes(1)
  })

  it('skips the deferred read-mark when history loads in a hidden tab', () => {
    // #404 visibility path: history fetched while the tab is hidden must not
    // be marked read; the visible-tab re-entry lives in useChannel's
    // visibilitychange handler (covered in useChannel.test.tsx).
    let onLoadedArg: (() => void) | undefined
    const markRead = vi.fn()
    vi.mocked(useChannel).mockImplementation((() => baseChannelMock({ markRead })) as any)
    vi.mocked(useMessages).mockImplementation(((_id: unknown, _subId: unknown, onLoaded: () => void) => {
      onLoadedArg = onLoaded
      return baseMessagesMock({ messages: [{ id: 'msg1', content: 'hi', type: 'regular', sender_id: 'user1' }] })
    }) as any)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })

    renderView()

    act(() => { onLoadedArg?.() })
    expect(markRead).not.toHaveBeenCalled()
  })

  it('shows a retryable error chip when the X-Card alerts fail to load', () => {
    const retryCatchUp = vi.fn()
    vi.mocked(useChannel).mockReturnValue(baseChannelMock({ isGM: true }) as any)
    vi.mocked(useMessages).mockReturnValue(baseMessagesMock() as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: true,
      retryCatchUp,
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)

    renderView()

    expect(screen.getByRole('alert')).toHaveTextContent("Could not load X-Card alerts. Try again.")
    const retryButton = screen.getByRole('button', { name: 'Retry loading X-Card alerts' })
    // Literal touch-target requirement (UX-1): banner Retry is min 44px tall.
    expect(retryButton.className).toContain('min-h-11')
    fireEvent.click(retryButton)
    expect(retryCatchUp).toHaveBeenCalledTimes(1)
  })

  it('retries messages from the error banner button', () => {    const refresh = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useChannel).mockReturnValue(baseChannelMock() as any)
    vi.mocked(useMessages).mockReturnValue(baseMessagesMock({
      messages: [],
      error: new Error('Failed to fetch messages'),
      refresh
    }) as any)

    renderView()

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load messages. Try again.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading messages' }))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('shows Retrying and disables the banner button while a retry runs', () => {
    vi.mocked(useChannel).mockReturnValue(baseChannelMock() as any)
    vi.mocked(useMessages).mockReturnValue(baseMessagesMock({
      messages: [],
      error: new Error('Failed to fetch messages'),
      retrying: true
    }) as any)

    renderView()

    expect(screen.getByRole('alert')).toHaveTextContent('Retrying')
    const retryButton = screen.getByRole('button', { name: 'Retry loading messages' })
    expect(retryButton).toBeDisabled()
  })
})

describe('ChannelView report a message (#467)', () => {
  const renderView = () =>
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

  const insertMock = vi.fn()

  const acceptReport = () =>
    fireEvent.click(screen.getByRole('checkbox', { name: /I understand this report goes to the server admin/ }))

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: false,
      retryCatchUp: vi.fn(),
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)
    vi.mocked(useMessages).mockReturnValue({
      messages: [{
        id: 'msg1',
        content: 'rude message',
        type: 'regular',
        sender_id: 'user2',
        channel_id: 'c1',
        created_at: new Date().toISOString(),
      }],
      reactions: {},
      loading: false,
      error: null,
      hasMore: false,
      loadingOlder: false,
      retrying: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn(),
      removeReaction: vi.fn(),
      retryMessage: vi.fn(),
      removePendingMessage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      loadOlder: vi.fn()
    } as any)

    // Spy on `from` only, so the rest of the real client (rpc, realtime, ...)
    // keeps working for sibling hooks rendered inside ChannelView.
    insertMock.mockReset()
    insertMock.mockResolvedValue({ error: null })
    const originalFrom = (supabase.from as (table: string) => unknown).bind(supabase)
    vi.spyOn(supabase, 'from').mockImplementation((table: string) =>
      table === 'abuse_reports' ? ({ insert: insertMock } as any) : (originalFrom(table) as any),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('inserts the report with the exact payload and toasts success', async () => {
    renderView()

    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.change(screen.getByLabelText('Why are you reporting this message?'), {
      target: { value: 'inappropriate content' },
    })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    expect(supabase.from).toHaveBeenCalledWith('abuse_reports')
    await waitFor(() =>
      expect(insertMock).toHaveBeenCalledWith({
        reporter_id: 'user1',
        reported_user_id: 'user2',
        channel_id: 'c1',
        message_id: 'msg1',
        reason: 'inappropriate content',
      }),
    )
    await waitFor(() =>
      expect(screen.getByText('Report submitted. Thank you for helping keep the game safe. You can message the server admin directly from Messages → Message Admin.')).toBeInTheDocument(),
    )
    // Sheet closes on success.
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Report this message' })).not.toBeInTheDocument(),
    )
  })

  it('toasts an error and keeps the sheet open when the insert fails', async () => {
    insertMock.mockResolvedValue({ error: { message: 'RLS violation' } })
    renderView()

    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.change(screen.getByLabelText('Why are you reporting this message?'), {
      target: { value: 'inappropriate content' },
    })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    await waitFor(() =>
      expect(screen.getByText('Failed to submit report. Please try again.')).toBeInTheDocument(),
    )
    expect(screen.getByRole('dialog', { name: 'Report this message' })).toBeInTheDocument()
  })

  it('tells the player when the message was already reported', async () => {
    insertMock.mockResolvedValue({ error: { code: '23505', message: 'duplicate key value violates unique constraint' } })
    renderView()

    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.change(screen.getByLabelText('Why are you reporting this message?'), {
      target: { value: 'inappropriate content' },
    })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    await waitFor(() =>
      expect(screen.getByText("You've already reported this message.")).toBeInTheDocument(),
    )
  })
})

describe('ChannelView viewport scroll lock (#620)', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false,
      alertCount: 0,
      catchUpError: false,
      retryCatchUp: vi.fn(),
      dismissAlert: vi.fn(),
      triggerXCard: vi.fn()
    } as any)
    // A loaded channel; the loading-skeleton tests override these below.
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Test Channel' },
      members: [{ user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      refetch: vi.fn(),
      // #806: the mark-unread handler waits for in-flight reads before writing.
      waitForReads: vi.fn().mockResolvedValue(undefined)
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user1' }],
      reactions: {},
      loading: false,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      toggleReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)
  })

  const renderView = () => render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/channel/c1']}>
        <Routes>
          <Route path="/channel/:id" element={<ChannelView />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  )

  it('anchors the loaded shell to the viewport instead of a computed 100dvh height', () => {
    // Regression test for #620: the shell sized itself with h-[100dvh] inside
    // the document-level app shell, so a drag starting on the header (the
    // channel name) scrolled the whole channel window. It must now be glued
    // to the viewport (fixed inset-0) with no position: relative override.
    // Asserted literally so a re-introduced height class fails.
    const { container } = renderView()
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveClass('fixed', 'inset-0')
    expect(root.className).not.toMatch(/h-\[100dvh\]/)
    expect(root.className).not.toMatch(/\brelative\b/)
  })

  it('anchors the loading skeleton shell the same way', () => {
    // The progressive-paint branch returns before the loaded one; it must
    // carry the same viewport anchor or the first paint scrolls too.
    vi.mocked(useChannel).mockReturnValue({
      channel: null,
      members: [],
      loading: true,
      error: null,
      isGM: false,
      myMemberInfo: null,
      gmOnlyResourcesUrl: null,
      refetch: vi.fn()
    } as any)

    vi.mocked(useMessages).mockReturnValue({
      messages: [],
      reactions: {},
      loading: true,
      sendMessage: vi.fn(),
      editMessage: vi.fn(),
      deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(),
      addReaction: vi.fn().mockResolvedValue(undefined),
      removeReaction: vi.fn().mockResolvedValue(undefined),
      toggleReaction: vi.fn().mockResolvedValue(undefined),
      jumpToMessage: vi.fn().mockResolvedValue('found')
    } as any)

    const { container } = renderView()
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveClass('fixed', 'inset-0')
    expect(root.className).not.toMatch(/h-\[100dvh\]/)
    expect(root.className).not.toMatch(/\brelative\b/)
  })

  it('compacts the chrome and scrolls the column on a short viewport (#885)', () => {
    // A short window (landscape phone, split screen) must keep Send reachable:
    // the column scrolls as a safety valve, the header gives up padding, and
    // the message region is addressable so the browser test can measure it.
    const { container } = renderView()
    const root = container.firstElementChild as HTMLElement
    const column = root.firstElementChild as HTMLElement
    // Literal classes (DAMP): dropping either regresses the fix.
    expect(column).toHaveClass('overflow-y-auto')
    expect(column.firstElementChild).toHaveClass('short:py-1')
    expect(container.querySelector('[data-testid="messages-region"]')).toBeInTheDocument()
    // The composer is pinned so an ancestor scroll (scrollIntoView on the
    // unread divider or a jump) cannot push Send below the fold.
    const composer = container.querySelector('[data-testid="composer-dropzone"]') as HTMLElement
    expect(composer.parentElement!.parentElement).toHaveClass('sticky', 'bottom-0')
  })
})

describe('ChannelView rooms (#621)', () => {
  const room = (over: Record<string, unknown> = {}) => ({
    id: 'r1', channel_id: 'c1', name: 'OOC', is_archived: false, status_text: null,
    allow_dice: true, allow_scenes: true, allow_npc: true, allow_whispers: true,
    created_by: 'u1', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z', ...over,
  })

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false, alertCount: 0, catchUpError: false, retryCatchUp: vi.fn(), dismissAlert: vi.fn(), triggerXCard: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' },
      members: [],
      loading: false,
      error: null,
      isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' },
      gmOnlyResourcesUrl: null,
      markRead: vi.fn(),
      refetch: vi.fn(),
    } as any)
    vi.mocked(useMessages).mockReturnValue({
      messages: [], reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false, retrying: false,
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
      addReaction: vi.fn(), removeReaction: vi.fn(), retryMessage: vi.fn(), removePendingMessage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined), loadOlder: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(), favoriteMessages: [], isFavorite: () => false,
      toggleFavorite: vi.fn(), patchFavoriteMessage: vi.fn(), loading: false, error: null, refetch: vi.fn(),
    } as any)
  })

  const renderAt = (path: string, extraRoute?: { path: string; element: React.ReactNode }) =>
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            {extraRoute && <Route path={extraRoute.path} element={extraRoute.element} />}
            <Route path="/channel/:id" element={<ChannelView />} />
            <Route path="/channel/:id/sub/:subId" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    )

  it('renders the room bar when the channel has rooms', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room()], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    expect(screen.getByRole('tablist', { name: 'Rooms' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'OOC' })).toBeInTheDocument()
  })

  it('renders the room bar for a GM before the first room exists', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [{ user_id: 'gm1', character_name: 'GM', is_blocked: false }],
      loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    // The create entry point must exist before the first room (#774).
    expect(screen.getByRole('tablist', { name: 'Rooms' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add room' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage rooms' })).toBeInTheDocument()
  })

  it('opens create from + Room and the manager from the gear', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [
        { user_id: 'gm1', character_name: 'GM', is_blocked: false },
        { user_id: 'p1', character_name: 'Hero', is_blocked: false },
      ],
      loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(screen.getByRole('dialog', { name: 'Create room' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Manage rooms' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close create room' }))

    fireEvent.click(screen.getByRole('button', { name: 'Manage rooms' }))
    expect(screen.getByRole('dialog', { name: 'Manage rooms' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Create room' })).not.toBeInTheDocument()
  })

  it('opens a room straight from the manager (#775)', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [{ user_id: 'gm1', character_name: 'GM', is_blocked: false }],
      loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    fireEvent.click(screen.getByRole('button', { name: 'Manage rooms' }))
    fireEvent.click(screen.getByRole('button', { name: /^OOC/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Open OOC' }))

    // The manager closes and the channel switches room behind it (#765 means
    // the subtree does not remount, so a lingering dialog would sit on top).
    expect(screen.queryByRole('dialog', { name: 'Manage rooms' })).not.toBeInTheDocument()
    expect(vi.mocked(useMessages)).toHaveBeenLastCalledWith('c1', 'r1', expect.any(Function))
  })

  it('creates a private room in one RPC and lands in it', async () => {
    const create = vi.fn().mockResolvedValue('r2')
    // The rooms list resolves from the hook on every render, so the created
    // room can appear in it before the realtime echo would have landed.
    let roomList: ReturnType<typeof room>[] = []
    vi.mocked(useSubChannels).mockImplementation(() => ({
      subChannels: roomList, archivedRooms: [], loading: false, error: null,
      create, rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any))
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [
        { user_id: 'gm1', character_name: 'GM', is_blocked: false },
        { user_id: 'p1', character_name: 'Hero', is_blocked: false },
        { user_id: 'p2', character_name: 'Muted', is_blocked: true },
      ],
      loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'Secret' } })
    fireEvent.click(screen.getByLabelText('Invited players'))
    // The GM and blocked players are never offered.
    expect(screen.queryByLabelText('GM')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Muted')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Hero'))

    roomList = [room({ id: 'r2', name: 'Secret', visibility: 'private' })]
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))

    expect(await screen.findByText('Room Secret created. Visible to 1 invited player.')).toBeInTheDocument()
    // One atomic RPC — never a create-then-invite chain (D10).
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith('Secret', {
      allow_dice: true,
      allow_scenes: true,
      allow_npc: true,
      allow_whispers: true,
    }, 'private', ['p1'])
    await waitFor(() => expect(vi.mocked(useMessages)).toHaveBeenLastCalledWith('c1', 'r2', expect.any(Function)))
    expect(screen.queryByRole('dialog', { name: 'Create room' })).not.toBeInTheDocument()
    // The GM lands in the new room, not on Main.
    expect(screen.getByRole('tab', { name: 'Secret' })).toHaveAttribute('aria-selected', 'true')
  })

  it('stays in a just-created room before the realtime echo lands (#765)', async () => {
    const create = vi.fn().mockResolvedValue('r2')
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [], archivedRooms: [], loading: false, error: null, confirmed: true,
      create, rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [], loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'OOC' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() => expect(vi.mocked(useMessages)).toHaveBeenLastCalledWith('c1', 'r2', expect.any(Function)))
    // The list only learns about the room from the realtime echo; a missing id
    // must not read as "deleted" and bounce the GM back to Main.
    expect(screen.queryByText("That room no longer exists. You're back in Main.")).not.toBeInTheDocument()
  })

  it('passes the route room through to useMessages', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room()], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    expect(vi.mocked(useMessages)).toHaveBeenCalledWith('c1', 'r1', expect.any(Function))
  })

  it('tells useChannel whether Main or a room is open', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')
    expect(vi.mocked(useChannel)).toHaveBeenLastCalledWith('c1', expect.any(Function), expect.any(Function), true)

    renderAt('/channel/c1/sub/r1')
    expect(vi.mocked(useChannel)).toHaveBeenLastCalledWith('c1', expect.any(Function), expect.any(Function), false)
  })

  it('dismisses only the room notifications when a room is read', async () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' }, members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, markRead: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    const onRead = vi.mocked(useChannel).mock.calls.at(-1)?.[1] as (() => void) | undefined
    act(() => onRead?.())

    // Opening a room must not close Main's ping, and vice versa.
    expect(notifyChannelRead).toHaveBeenCalledWith('c1', 'user1', true, 'r1')
  })

  it('clears the Main dot once Main history loads and is read', async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    const markMainRead = vi.fn()
    vi.mocked(useSubChannelUnread).mockReturnValue({ counts: { main: 2 }, markRoomRead: vi.fn(), markMainRead, refetch: vi.fn() } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' }, members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, markRead: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    const onLoaded = vi.mocked(useMessages).mock.calls.at(-1)?.[2] as (() => void) | undefined
    await act(async () => { onLoaded?.() })

    await waitFor(() => expect(markMainRead).toHaveBeenCalled())
  })

  it('refreshes the launcher badge after the room read mark resolves', async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    const markRoomRead = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useSubChannelUnread).mockReturnValue({ counts: {}, markRoomRead, markMainRead: vi.fn(), refetch: vi.fn() } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' }, members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, markRead: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    // useMessages' third argument is the history-loaded callback.
    const onLoaded = vi.mocked(useMessages).mock.calls.at(-1)?.[2] as (() => void) | undefined
    await act(async () => { onLoaded?.() })

    // Rooms only clear their own mark once the history actually rendered.
    await waitFor(() => expect(markRoomRead).toHaveBeenCalledWith('r1'))
    await waitFor(() => expect(refreshAppBadge).toHaveBeenCalledWith('user1', true))
  })

  it('falls back to Main with a toast when the room does not exist', async () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/bogus', { path: '/channel/c1', element: <div>MAIN TIMELINE</div> })

    expect(await screen.findByText('MAIN TIMELINE')).toBeInTheDocument()
    expect(await screen.findByText("That room no longer exists. You're back in Main.")).toBeInTheDocument()
  })

  it('does not treat an unconfirmed (cached) room list as proof the room is gone (#825)', async () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [], archivedRooms: [], loading: false, error: null, confirmed: false,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/bogus', { path: '/channel/c1', element: <div>MAIN TIMELINE</div> })

    expect(screen.queryByText('MAIN TIMELINE')).not.toBeInTheDocument()
    expect(screen.queryByText("That room no longer exists. You're back in Main.")).not.toBeInTheDocument()
  })

  it('hides the dice FAB when the active room turns dice off', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1', allow_dice: false })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), setCapabilities: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    expect(screen.queryByRole('button', { name: 'Open dice roller' })).not.toBeInTheDocument()
  })

  it('shows the active room status, never the Main one', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1', status_text: 'Room status' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), patchRoomStatus: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', status_text: 'Main status' },
      members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    expect(screen.getByText('Room status')).toBeInTheDocument()
    expect(screen.queryByText('Main status')).not.toBeInTheDocument()
  })

  it('shows the Main status when no room is open', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1', status_text: 'Room status' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), patchRoomStatus: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', status_text: 'Main status' },
      members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1')

    expect(screen.getByText('Main status')).toBeInTheDocument()
    expect(screen.queryByText('Room status')).not.toBeInTheDocument()
  })

  it('patches the open room on save instead of refetching the channel', async () => {
    updateStatusMock.mockResolvedValue(null)
    const patchRoomStatus = vi.fn()
    const refetch = vi.fn()
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1', status_text: 'Room status' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), patchRoomStatus, refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', status_text: 'Main status' },
      members: [], loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, gmOnlyResourcesUrl: null, refetch,
    } as any)

    renderAt('/channel/c1/sub/r1')
    fireEvent.click(screen.getByText('Edit'))
    fireEvent.change(screen.getByDisplayValue('Room status'), { target: { value: 'Updated room status' } })
    fireEvent.click(screen.getByText('Save Status'))

    await waitFor(() => expect(patchRoomStatus).toHaveBeenCalledWith('r1', 'Updated room status'))
    expect(refetch).not.toHaveBeenCalled()
  })

  it('keeps the bar read-only while a deep-linked room is unresolved', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [], archivedRooms: [], loading: true, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), patchRoomStatus: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', status_text: 'Main status' },
      members: [], loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    // Saving here would write an empty draft over the room's real status.
    expect(screen.queryByText('Edit')).not.toBeInTheDocument()
    expect(screen.queryByText('No status set.')).not.toBeInTheDocument()
  })

  it('drops an unsaved draft when the GM switches rooms', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [
        room({ id: 'r1', name: 'OOC', status_text: 'Room one' }),
        room({ id: 'r2', name: 'Dice', status_text: 'Room two' }),
      ],
      archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), patchRoomStatus: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', status_text: 'Main status' },
      members: [], loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')
    fireEvent.click(screen.getByText('Edit'))
    fireEvent.change(screen.getByDisplayValue('Room one'), { target: { value: 'Half-written draft' } })

    fireEvent.click(screen.getByRole('tab', { name: 'Dice' }))

    // The editor must not survive the switch: saving it would overwrite the
    // other room's status.
    expect(screen.queryByText('Save Status')).not.toBeInTheDocument()
    expect(screen.getByText('Room two')).toBeInTheDocument()
  })

  it('keeps the channel chrome mounted and the room tab focused while the new room loads (#765)', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room()], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useMessages).mockImplementation(((_id: unknown, subChannelId: string | null) => ({
      messages: [], reactions: {}, loading: subChannelId !== null, error: null, hasMore: false,
      loadingOlder: false, retrying: false,
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
      addReaction: vi.fn(), removeReaction: vi.fn(), retryMessage: vi.fn(), removePendingMessage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined), loadOlder: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    })) as any)

    renderAt('/channel/c1')

    const roomTab = screen.getByRole('tab', { name: 'OOC' })
    roomTab.focus()
    fireEvent.click(roomTab)

    // The header and the tablist are the same DOM nodes: only the timeline
    // swaps to skeletons while the room's history loads.
    expect(screen.getByRole('tab', { name: 'OOC' })).toHaveFocus()
    expect(screen.getByText('Goblin Cave')).toBeInTheDocument()
    expect(screen.queryByTestId('channel-name-skeleton')).not.toBeInTheDocument()
    expect(screen.getByTestId('message-skeletons')).toBeInTheDocument()
  })

  it('does not clear the Main dot until Main history loads after a room switch (#765)', async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    const markMainRead = vi.fn()
    vi.mocked(useSubChannelUnread).mockReturnValue({
      counts: { main: 2 }, markRoomRead: vi.fn().mockResolvedValue(undefined), markMainRead, refetch: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' }, members: [], loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' }, markRead: vi.fn(), refetch: vi.fn(),
    } as any)

    renderAt('/channel/c1/sub/r1')

    // The room's history loads.
    await act(async () => { vi.mocked(useMessages).mock.calls.at(-1)?.[2]?.() })
    expect(markMainRead).not.toHaveBeenCalled()

    // The tab carries an unread dot, so match by prefix.
    fireEvent.click(screen.getByRole('tab', { name: /^Main/ }))

    // On the first render after the switch `messagesLoaded` is still the room's
    // value; clearing Main's dot here would hide posts never fetched.
    expect(markMainRead).not.toHaveBeenCalled()

    await act(async () => { vi.mocked(useMessages).mock.calls.at(-1)?.[2]?.() })
    await waitFor(() => expect(markMainRead).toHaveBeenCalled())
  })

  it('handles the same dead room link again after returning to Main (#765)', async () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1' })], archivedRooms: [], loading: false, error: null, confirmed: true, confirmations: 1,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)

    function PathProbe() {
      const location = useLocation()
      return <span data-testid="loc">{location.pathname}</span>
    }

    // ChannelView stays mounted on both routes: that is the case the ref reset
    // exists for. A fresh instance would pass this test without the fix.
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1/sub/bogus']}>
          <PathProbe />
          <Link to="/channel/c1/sub/bogus">dead room</Link>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
            <Route path="/channel/:id/sub/:subId" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    )

    // First visit: the dead link falls back to Main.
    expect(await screen.findByText("That room no longer exists. You're back in Main.")).toBeInTheDocument()
    expect(screen.getByTestId('loc')).toHaveTextContent('/channel/c1')

    fireEvent.click(screen.getByText('dead room'))

    // The same link must redirect again instead of leaving an empty room.
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/channel/c1'))
    expect(await screen.findAllByText("That room no longer exists. You're back in Main.")).toHaveLength(2)
  })

  it('never paints the previous room history under the new room (#765)', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room({ id: 'r1', name: 'OOC' })], archivedRooms: [], loading: false, error: null, confirmed: true, confirmations: 1,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    // The hook still reports Main's window with rows while the route is OOC.
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'main-msg', content: 'main-only text', type: 'regular', sender_id: 'user1' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false, retrying: false,
      loadedScope: 'c1:main',
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
      addReaction: vi.fn(), removeReaction: vi.fn(), retryMessage: vi.fn(), removePendingMessage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined), loadOlder: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)

    renderAt('/channel/c1/sub/r1')

    expect(screen.queryByText('main-only text')).not.toBeInTheDocument()
    expect(screen.getByTestId('message-skeletons')).toBeInTheDocument()
  })

  it('drops the creation exemption once a post-create refresh confirms (#765)', async () => {
    const create = vi.fn().mockResolvedValue('r2')
    let roomList: ReturnType<typeof room>[] = []
    // The room list is revalidated by the post-create refetch: the first
    // confirmation (at creation) predates the new room, the next one is
    // authoritative.
    let confirmations = 3
    const refetch = vi.fn(() => {
      confirmations += 1
      roomList = [room({ id: 'r2', name: 'OOC' })]
    })
    vi.mocked(useSubChannels).mockImplementation(() => ({
      subChannels: roomList, archivedRooms: [], loading: false, error: null, confirmed: true,
      confirmations, create, rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch,
    } as any))
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave', gm_id: 'gm1', is_archived: false },
      members: [], loading: false, error: null, isGM: true,
      myMemberInfo: { id: 'm1', user_id: 'gm1' }, gmOnlyResourcesUrl: null, refetch: vi.fn(),
    } as any)

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/channel/c1']}>
          <Link to="/channel/c1">main</Link>
          <Link to="/channel/c1/sub/r2">stale room link</Link>
          <Routes>
            <Route path="/channel/:id" element={<ChannelView />} />
            <Route path="/channel/:id/sub/:subId" element={<ChannelView />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    )

    // Create the room: the route moves to it before its row is in the list.
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'OOC' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))
    await waitFor(() => expect(vi.mocked(useMessages)).toHaveBeenLastCalledWith('c1', 'r2', expect.any(Function)))
    expect(refetch).toHaveBeenCalled()

    // A refresh that started after creation confirmed the list. The room is
    // then deleted elsewhere, so its stale link is a dead link again.
    fireEvent.click(screen.getByText('main'))
    roomList = []
    fireEvent.click(screen.getByText('stale room link'))

    expect(await screen.findByText("That room no longer exists. You're back in Main.")).toBeInTheDocument()
  })

  it('drops the reply target when the room changes (#765)', () => {
    vi.mocked(useSubChannels).mockReturnValue({
      subChannels: [room()], archivedRooms: [], loading: false, error: null,
      create: vi.fn(), rename: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), refetch: vi.fn(),
    } as any)
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'test', type: 'regular', sender_id: 'user2', created_at: '2026-10-05T10:00:00Z' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false, retrying: false,
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
      addReaction: vi.fn(), removeReaction: vi.fn(), retryMessage: vi.fn(), removePendingMessage: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined), loadOlder: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)

    renderAt('/channel/c1')

    fireEvent.click(screen.getByLabelText('Reply'))
    expect(screen.getByText(/Replying to/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'OOC' }))

    // A reply picked in Main must never be sent into the room.
    expect(screen.queryByText(/Replying to/)).not.toBeInTheDocument()
  })
})

describe('ChannelView offline reading (#825)', () => {
  const renderChannel = () => render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/channel/c1']}>
        <Routes>
          <Route path="/channel/:id" element={<ChannelView />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  )

  const baseChannel = {
    id: 'c1', name: 'Saved Channel', gm_id: 'gm1', avatar_url: null,
    is_archived: false, game_system: 'generic', status_text: null,
  }

  const mockMessages = (overrides: Record<string, unknown> = {}) => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'hello', type: 'regular', sender_id: 'user1' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false,
      stale: false, cachedAt: null,
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(),
      toggleReaction: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
      ...overrides,
    } as any)
  }

  beforeEach(() => {
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false, alertCount: 0, catchUpError: false,
      retryCatchUp: vi.fn(), dismissAlert: vi.fn(), triggerXCard: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: baseChannel,
      members: [{ id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' },
      gmOnlyResourcesUrl: null, lastReadAt: null, refetch: vi.fn(),
      waitForReads: vi.fn().mockResolvedValue(undefined),
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(), favoriteMessages: [], isFavorite: () => false,
      toggleFavorite: vi.fn(), patchFavoriteMessage: vi.fn(), loading: false, error: null, refetch: vi.fn(),
    } as any)
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage: vi.fn().mockResolvedValue(null) } as any)
  })

  afterEach(() => {
    act(() => window.dispatchEvent(new Event('online')))
    clearRealtimeStatus('channel-chip-test')
  })

  it('shows one quiet line with the saved-copy time while stale', () => {
    const savedAt = new Date()
    savedAt.setHours(12, 4, 0, 0)
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'saved', type: 'regular', sender_id: 'user1' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false,
      stale: true, cachedAt: savedAt.toISOString(),
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(),
      toggleReaction: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)

    renderChannel()

    const notice = screen.getByTestId('saved-copy-notice')
    expect(notice).toHaveTextContent('Showing saved messages · Last updated 12:04')
    // Details live in the offline header chip, not here.
    expect(within(notice).queryByRole('button')).not.toBeInTheDocument()
  })

  it('hides the saved-copy line once the network confirms the window', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'fresh', type: 'regular', sender_id: 'user1' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false,
      stale: false, cachedAt: null,
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(),
      toggleReaction: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)

    renderChannel()

    expect(screen.queryByTestId('saved-copy-notice')).not.toBeInTheDocument()
  })

  it('explains that a never-opened channel is unavailable offline', () => {
    window.dispatchEvent(new Event('offline'))
    try {
      vi.mocked(useMessages).mockReturnValue({
        messages: [], reactions: {}, loading: false,
        error: new Error('Not available offline.'), hasMore: false, loadingOlder: false,
        stale: false, cachedAt: null,
        sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(),
        sendDiceRoll: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(),
        toggleReaction: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
      } as any)

      renderChannel()

      expect(screen.getByRole('alert')).toHaveTextContent('Not available offline. Open this channel once while connected.')
      expect(screen.getByRole('button', { name: 'Retry loading messages' })).toBeInTheDocument()
    } finally {
      window.dispatchEvent(new Event('online'))
    }
  })

  it('renders a cached channel without the loading skeleton', () => {
    vi.mocked(useMessages).mockReturnValue({
      messages: [{ id: 'msg1', content: 'cached', type: 'regular', sender_id: 'user1' }],
      reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false,
      stale: true, cachedAt: new Date().toISOString(),
      sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(),
      sendDiceRoll: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(),
      toggleReaction: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
    } as any)

    renderChannel()

    expect(screen.queryByTestId('message-skeletons')).not.toBeInTheDocument()
    expect(screen.getByText('Saved Channel')).toBeInTheDocument()
  })

  it('shows the offline chip in the channel header, not the floating host', () => {
    mockMessages()
    renderChannel()

    act(() => window.dispatchEvent(new Event('offline')))

    const chip = screen.getByTestId('connection-chip')
    expect(chip).toHaveAttribute('data-state', 'offline')
    expect(chip.closest('[data-testid="app-banner-host"]')).toBeNull()
    // Same tool row as the sidebar toggle: the chip is in the channel header.
    const tools = screen.getByRole('button', { name: 'Toggle sidebar menu' }).parentElement
    expect(tools).toContainElement(chip)
  })

  it('opens the saved-content explanation from the channel header chip', () => {
    mockMessages()
    renderChannel()
    act(() => window.dispatchEvent(new Event('offline')))

    fireEvent.click(screen.getByRole('button', { name: /you're offline/i }))

    expect(screen.getByTestId('connection-details')).toHaveTextContent(/New messages, edits, and reactions sync/)
    expect(screen.getByTestId('connection-details')).toHaveTextContent(/Sending needs a connection/)
  })

  it('keeps a brief channel resubscribe out of the header', () => {
    mockMessages()
    renderChannel()

    act(() => reportRealtimeStatus('channel-chip-test', 'CHANNEL_ERROR'))

    expect(screen.queryByTestId('connection-chip')).not.toBeInTheDocument()
    act(() => reportRealtimeStatus('channel-chip-test', 'SUBSCRIBED'))
  })

  it('shows the chip on the loading skeleton header before AppNav exists', () => {
    vi.mocked(useChannel).mockReturnValue({
      channel: null, members: [], loading: true, error: null, isGM: false,
      myMemberInfo: undefined, refetch: vi.fn(),
    } as any)
    mockMessages()
    renderChannel()

    act(() => window.dispatchEvent(new Event('offline')))

    expect(screen.getByTestId('channel-name-skeleton')).toBeInTheDocument()
    const chip = screen.getByTestId('connection-chip')
    expect(chip).toHaveAttribute('data-state', 'offline')
    // The wrapper reserves the chip's height so the skeleton does not shift.
    expect(chip.parentElement).toHaveClass('min-h-11')
  })
})

describe('ChannelView own send while scrolled up (#809)', () => {
  let scrollTop = 0
  let scrollHeight = 1000

  beforeEach(() => {
    scrollTop = 0
    scrollHeight = 1000
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
    // The timeline's own scroll metrics: MessageList reads these on the
    // role="log" container to decide whether the viewer is at the bottom.
    Object.defineProperty(window.HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get: () => scrollHeight,
    })
    Object.defineProperty(window.HTMLElement.prototype, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (v: number) => { scrollTop = v },
    })
    vi.mocked(usePushNotifications).mockReturnValue({ preferences: { badge_enabled: true } } as any)
    vi.mocked(useSafetyCardEvents).mockReturnValue({
      alertActive: false, alertCount: 0, catchUpError: false, retryCatchUp: vi.fn(), dismissAlert: vi.fn(), triggerXCard: vi.fn(),
    } as any)
    vi.mocked(useChannel).mockReturnValue({
      channel: { id: 'c1', name: 'Goblin Cave' },
      members: [{ id: 'm1', user_id: 'user1', is_active_player: true, character_name: 'Hero' }],
      loading: false, error: null, isGM: false,
      myMemberInfo: { id: 'm1', user_id: 'user1' },
      lastReadAt: null, gmOnlyResourcesUrl: null, refetch: vi.fn(),
      waitForReads: vi.fn().mockResolvedValue(undefined),
    } as any)
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set<string>(), favoriteMessages: [], isFavorite: () => false,
      toggleFavorite: vi.fn(), patchFavoriteMessage: vi.fn(), loading: false, error: null, refetch: vi.fn(),
    } as any)
    vi.mocked(useMarkMessageUnread).mockReturnValue({ markUnreadMessage: vi.fn().mockResolvedValue(null) } as any)
  })

  afterEach(() => {
    delete (window.HTMLElement.prototype as any).scrollHeight
    delete (window.HTMLElement.prototype as any).scrollTop
  })

  const failedOwnRoll = {
    id: 'cr-9',
    content: 'Rolling `1d20`',
    type: 'dice_roll',
    sender_id: 'user1',
    whisper_to: null,
    pending: true,
    error: 'Roll was not confirmed. Tap retry to reroll.',
    roll_dc: null,
    roll_success: null,
    created_at: '2026-10-05T10:05:00Z',
  }

  const messagesWith = (rows: any[], retryMessage = vi.fn()) => ({
    messages: rows, reactions: {}, loading: false, error: null, hasMore: false, loadingOlder: false, retrying: false,
    sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), sendDiceRoll: vi.fn(),
    addReaction: vi.fn(), removeReaction: vi.fn(), toggleReaction: vi.fn(),
    retryMessage, removePendingMessage: vi.fn(),
    refresh: vi.fn().mockResolvedValue(undefined), loadOlder: vi.fn(), jumpToMessage: vi.fn().mockResolvedValue('found'),
  } as any)

  const view = () => (
    <ToastProvider>
      <MemoryRouter initialEntries={['/channel/c1']}>
        <Routes>
          <Route path="/channel/:id" element={<ChannelView />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  )

  const scrollUp = () => {
    const list = screen.getByRole('log')
    list.scrollTop = 200
    fireEvent.scroll(list)
    return list
  }

  it('brings a failed send into view in the unfiltered timeline', () => {
    const retryMessage = vi.fn()
    const pub = { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' }
    vi.mocked(useMessages).mockReturnValue(messagesWith([pub], retryMessage))

    const { rerender } = render(view())
    const list = scrollUp()

    vi.mocked(useMessages).mockReturnValue(messagesWith([pub, failedOwnRoll], retryMessage))
    scrollHeight = 1150
    rerender(view())

    // The append lands below the fold; #809 brings it — and its failure — into
    // view instead of leaving the player looking at the source message.
    expect(list.scrollTop).toBe(1150)
    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retryMessage).toHaveBeenCalledWith('cr-9')
  })

  it('brings a failed send into view in the Favorites view', () => {
    const retryMessage = vi.fn()
    const pub = { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' }
    const fav = { id: 'fav', content: 'saved post', type: 'regular', sender_id: 'user1', whisper_to: null, created_at: '2026-10-05T10:01:00Z' }
    vi.mocked(useMessageFavorites).mockReturnValue({
      favoriteIds: new Set(['fav']), favoriteMessages: [], isFavorite: () => true,
      toggleFavorite: vi.fn(), patchFavoriteMessage: vi.fn(), loading: false, error: null, refetch: vi.fn(),
    } as any)
    vi.mocked(useMessages).mockReturnValue(messagesWith([pub, fav], retryMessage))

    const { rerender } = render(view())
    fireEvent.click(screen.getByRole('button', { name: 'Show favorites only' }))
    const list = scrollUp()

    vi.mocked(useMessages).mockReturnValue(messagesWith([pub, fav, failedOwnRoll], retryMessage))
    scrollHeight = 1150
    rerender(view())

    // The append lands below the fold; #809 brings it — and its failure — into
    // view instead of leaving the player looking at the source message.
    expect(list.scrollTop).toBe(1150)
    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retryMessage).toHaveBeenCalledWith('cr-9')
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
  })

  it('brings a failed send into view in the Whispers view', () => {
    const retryMessage = vi.fn()
    const pub = { id: 'pub', content: 'public post', type: 'regular', sender_id: 'user2', whisper_to: null, created_at: '2026-10-05T10:00:00Z' }
    const whisper = { id: 'wh', content: 'my whisper', type: 'regular', sender_id: 'user1', whisper_to: 'user2', created_at: '2026-10-05T10:01:00Z' }
    vi.mocked(useMessages).mockReturnValue(messagesWith([pub, whisper], retryMessage))

    const { rerender } = render(view())
    fireEvent.click(screen.getByRole('button', { name: 'Show whispers only' }))
    const list = scrollUp()

    vi.mocked(useMessages).mockReturnValue(messagesWith([pub, whisper, failedOwnRoll], retryMessage))
    scrollHeight = 1150
    rerender(view())

    // The append lands below the fold; #809 brings it — and its failure — into
    // view instead of leaving the player looking at the source message.
    expect(list.scrollTop).toBe(1150)
    expect(screen.getByText(/Failed to send:/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retryMessage).toHaveBeenCalledWith('cr-9')
    expect(screen.queryByText('public post')).not.toBeInTheDocument()
  })
})
