import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider, useLocation, useNavigate } from 'react-router-dom'
import { AdminView } from './AdminView'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../auth/useAuth'
import { useToast } from '../../contexts/ToastContext'
import { useAppSetting } from '../../hooks/useAppSetting'

function BackProbe() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)} data-testid="back-probe">
      back
    </button>
  )
}

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}))

vi.mock('../auth/useAuth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../../contexts/ToastContext', () => ({
  useToast: vi.fn().mockReturnValue({ addToast: vi.fn(), removeToast: vi.fn() }),
}))

vi.mock('../../hooks/useAppSetting', () => ({
  useAppSetting: vi.fn().mockImplementation((key: string, fallback: any) => {
    const map: Record<string, unknown> = {
      max_channels_per_user: 10,
      image_uploading_enabled: false,
      image_max_size_mb: 5,
      image_retention_days: 0,
    }
    return { value: map[key] ?? fallback, loading: false, error: null, refresh: vi.fn() }
  }),
}))

const adminUser = {
  user: { id: 'admin1' } as any,
  profile: { id: 'admin1', server_admin: true } as any,
}

const makeUser = (over: Record<string, unknown> = {}) => ({
  id: 'u1', display_name: 'Alice', email: 'alice@example.com', channel_count: 3, channels: [],
  last_login_at: '2026-03-01T00:00:00Z', last_message_at: '2026-03-02T00:00:00Z', message_count: 12,
  created_at: '2026-01-01T00:00:00Z', is_suspended: false, avatar_url: null,
  server_admin: false, email_verified: true, provider: 'email',
  ...over,
})

const users = [
  makeUser({ id: 'u1' }),
  makeUser({ id: 'u2', display_name: null, email: 'bob@example.com', channel_count: 0, is_suspended: false, last_login_at: null, message_count: 0 }),
]

const channels = [
  { id: 'c1', name: 'Curse of Strahd', game_system: 'shadowdark', gm_id: 'u1', member_count: 5, created_at: '2026-01-01T00:00:00Z', last_message_at: '2026-02-01T00:00:00Z', gm_display_name: 'Alice', human_sender_count: 3, human_message_count: 40, join_mode: 'approval', pending_request_count: 1, listing_takedown_at: null },
  { id: 'c2', name: 'Empty', game_system: 'none', gm_id: null, member_count: 0, created_at: '2026-03-01T00:00:00Z', last_message_at: null, gm_display_name: null, human_sender_count: 1, human_message_count: 4, join_mode: 'invite', pending_request_count: 0, listing_takedown_at: null },
]

describe('AdminView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAppSetting).mockImplementation((key: string, fallback: any) => {
      const map: Record<string, unknown> = {
        max_channels_per_user: 10,
        image_uploading_enabled: false,
        image_max_size_mb: 5,
        image_retention_days: 0,
      }
      return { value: map[key] ?? fallback, loading: false, error: null, refresh: vi.fn() }
    })
    vi.mocked(useAuth).mockReturnValue(adminUser as any)
    defaultRpc()
  })

  const switchToChannelsTab = () =>
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('tab', { name: 'Channels' })
    )

  const openUserModal = async (name: string) => {
    await screen.findByText(name)
    fireEvent.click(within(screen.getByText(name).closest('tr') as HTMLTableRowElement).getByRole('button', { name: new RegExp(name) }))
  }

  it('renders stats row with total users, channels, and image storage', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    expect(await screen.findByText('Total Users')).toBeInTheDocument()
    expect(screen.getAllByText('2', { selector: 'div.text-2xl' })).toHaveLength(2)
    expect(screen.getByText('Total Channels')).toBeInTheDocument()
    expect(screen.getByText('Image Storage')).toBeInTheDocument()
    expect(screen.getByText('1 MB', { selector: 'div.text-2xl' })).toBeInTheDocument()
  })

  it('scrolls its own content under a bounded shell so the top bars stay put', async () => {
    const { container } = render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )
    await screen.findByText('Alice')

    // DAMP literals: the console root fills the bounded <main> and owns the
    // scroll (min-h-0 + overflow-y-auto) so the app nav stays fixed. See
    // AppShell + #704.
    const root = container.firstElementChild!
    expect(root).toHaveClass('flex-1')
    expect(root).toHaveClass('min-h-0')
    expect(root).toHaveClass('overflow-y-auto')
  })

  it('renders users tab by default with channel counts and join dates', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    expect(await screen.findByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(screen.getByText('Server Admin')).toBeInTheDocument()
  })

  it('renders channels tab with system, members, and dates', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()

    expect(await screen.findByText('Curse of Strahd')).toBeInTheDocument()
    expect(screen.getByText('Shadowdark')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('Empty')).toBeInTheDocument()
  })

  it('links each channel name to its read-only admin view', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()

    expect(await screen.findByRole('link', { name: 'Open Curse of Strahd read-only' }))
      .toHaveAttribute('href', '/admin/channels/c1')
  })

  it('renders the Active Channels card with the active count', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    // DAMP literals: c1 has 3 senders / 40 messages (active), c2 has
    // 1 sender / 4 messages (inactive), so the card shows 1.
    expect(await screen.findByText('Active Channels')).toBeInTheDocument()
    expect(screen.getByText('1', { selector: 'div.text-2xl' })).toBeInTheDocument()
    // #808: the rule is windowed server-side, so the caption must state the
    // window rather than implying lifetime activity.
    expect(screen.getByText('2+ posters · 15+ posts in 14 days')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' }))
      .toHaveAttribute('aria-pressed', 'false')
  })

  it('clicking the Active Channels card filters the channels table', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Active Channels')
    fireEvent.click(screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' }))

    expect(await screen.findByText('Curse of Strahd')).toBeInTheDocument()
    expect(screen.queryByText('Empty')).not.toBeInTheDocument()
    expect(screen.getByText('Showing active channels only')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' }))
      .toHaveAttribute('aria-pressed', 'true')
    // Table shape is unchanged: name links still open the read-only view.
    expect(screen.getByRole('link', { name: 'Open Curse of Strahd read-only' }))
      .toHaveAttribute('href', '/admin/channels/c1')
  })

  it('Show all clears the active filter', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Active Channels')
    fireEvent.click(screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' }))
    expect(await screen.findByText('Showing active channels only')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(await screen.findByText('Empty')).toBeInTheDocument()
    expect(screen.queryByText('Showing active channels only')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' }))
      .toHaveAttribute('aria-pressed', 'false')
  })

  it('clicking the Active Channels card again toggles the filter off', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Active Channels')
    const card = screen.getByRole('button', { name: 'Active Channels: 1. Show channels active in the last 14 days' })
    fireEvent.click(card)
    expect(await screen.findByText('Showing active channels only')).toBeInTheDocument()

    fireEvent.click(card)
    expect(await screen.findByText('Empty')).toBeInTheDocument()
    expect(screen.queryByText('Showing active channels only')).not.toBeInTheDocument()
  })

  it('shows an empty state when no channel meets the active rule', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({
        data: [{ ...channels[1], id: 'c9', name: 'Quiet' }],
        error: null,
      })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
      if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: null, error: null })
    }) as any)
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    // DAMP literal: the lone channel has 1 sender / 4 messages, below the
    // 2-sender / 15-message rule, so filtering empties the table.
    await screen.findByText('Active Channels')
    fireEvent.click(screen.getByRole('button', { name: 'Active Channels: 0. Show channels active in the last 14 days' }))
    expect(await screen.findByText('No channels match the current filter.')).toBeInTheDocument()
    expect(screen.queryByText('Quiet')).not.toBeInTheDocument()
  })

  const switchToArchivedTab = () =>
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('tab', { name: 'Archived' })
    )

  it('renders archived tab with GM name, GM email, and player characters', async () => {
    archivedRpc(archived)
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByRole('navigation', { name: 'Admin sections' })
    switchToArchivedTab()

    expect(await screen.findByText('Winter Archive')).toBeInTheDocument()
    expect(screen.getByText('Gina GM')).toBeInTheDocument()
    expect(screen.getByText('gina@example.com')).toBeInTheDocument()
    expect(screen.getByText('Tom, Cora')).toBeInTheDocument()
    expect(screen.getByText('Shadowdark')).toBeInTheDocument()
    // A GM with no display name still shows their email, with a dash for the name.
    expect(await screen.findByText('Nameless GM Archive')).toBeInTheDocument()
    const namelessRow = screen.getByText('Nameless GM Archive').closest('tr') as HTMLTableRowElement
    expect(within(namelessRow).getByText('noname@example.com')).toBeInTheDocument()
    expect(within(namelessRow).getAllByText('—')).toHaveLength(2)
  })

  it('badges orphaned archived channels and shows a dash for an empty roster', async () => {
    archivedRpc(archived)
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByRole('navigation', { name: 'Admin sections' })
    switchToArchivedTab()

    expect(await screen.findByText('Orphaned Archive')).toBeInTheDocument()
    const row = screen.getByText('Orphaned Archive').closest('tr') as HTMLTableRowElement
    expect(within(row).getByText('Orphaned')).toBeInTheDocument()
    expect(within(row).queryByText('gina@example.com')).not.toBeInTheDocument()
    // The orphaned row's empty roster and missing last-active date are dashes.
    expect(within(row).getAllByText('—')).toHaveLength(2)
  })

  it('renders archived channel names as plain text, not links', async () => {
    archivedRpc(archived)
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByRole('navigation', { name: 'Admin sections' })
    switchToArchivedTab()

    const cell = await screen.findByText('Winter Archive')
    expect(cell.tagName).toBe('TD')
    expect(cell.querySelector('a')).toBeNull()
  })

  it('shows an empty state when there are no archived channels', async () => {
    archivedRpc([])
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByRole('navigation', { name: 'Admin sections' })
    switchToArchivedTab()

    expect(await screen.findByText('No archived channels.')).toBeInTheDocument()
  })

  it('shows an archived-tab error with Retry and recovers on refetch', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let calls = 0
    archivedRpc([], {
      admin_list_archived_channels: () => {
        calls += 1
        return calls === 1
          ? { data: null, error: new Error('DB down') }
          : { data: archived, error: null }
      },
    })
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByRole('navigation', { name: 'Admin sections' })
    switchToArchivedTab()

    expect(await screen.findByText('Failed to load archived channels.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Winter Archive')).toBeInTheDocument()
  })

  it('keeps the rest of the console usable when the archived fetch fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
      if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: null, error: new Error('DB down') })
      return Promise.resolve({ data: null, error: null })
    }) as any)
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    // Users tab still renders its rows; only the Archived tab degrades.
    await screen.findByText('Alice')
    switchToArchivedTab()
    expect(await screen.findByText('Failed to load archived channels.')).toBeInTheDocument()
    expect(screen.queryByText('Failed to load admin data.')).not.toBeInTheDocument()
  })

  it('badges orphaned channels and claims them as GM', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()

    expect(await screen.findByText('Orphaned')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Claim' }))

    // #855: claiming asks first instead of making the admin the GM on one tap.
    const dialog = await screen.findByRole('dialog', { name: 'Claim this channel?' })
    expect(supabase.rpc).not.toHaveBeenCalledWith('admin_claim_channel', expect.anything())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Claim channel' }))

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_claim_channel', { p_channel_id: 'c2' })
      expect(addToast).toHaveBeenCalledWith('Channel claimed. You are now the GM.', 'success')
    })
  })

  it('does not claim a channel when the confirmation is cancelled', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Claim' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Claim this channel?' })).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Claim this channel?' })).not.toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalledWith('admin_claim_channel', expect.anything())
  })

  it('shows a toast when claiming fails', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_claim_channel') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: null, error: null })
    }) as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Claim' }))
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Claim this channel?' }))
        .getByRole('button', { name: 'Claim channel' }),
    )

    await waitFor(() => {
      expect(addToast).toHaveBeenCalledWith('Failed to claim channel.', 'error')
    })
  })

  it('opens the user detail modal on row click and shows email, login, activity, and message count', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(within(dialog).getByText(/alice@example\.com/)).toBeInTheDocument()
    expect(within(dialog).getByText(/verified/)).toBeInTheDocument()
    expect(within(dialog).getByText(/email/)).toBeInTheDocument()
    expect(within(dialog).getByText('12')).toBeInTheDocument()
    expect(supabase.rpc).toHaveBeenCalledWith('admin_get_user_history', { p_user_id: 'u1' })
  })

  it('makes the user name a keyboard-reachable button that opens the modal', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    const aliceRow = screen.getByText('Alice').closest('tr') as HTMLTableRowElement
    const nameButton = within(aliceRow).getByRole('button', { name: /Alice/ })
    expect(nameButton.tagName).toBe('BUTTON')

    // Native <button> is keyboard-activatable; simulate the click the browser
    // dispatches on Enter/Space so jsdom covers the keyboard path.
    fireEvent.click(nameButton)

    expect(screen.getByRole('dialog', { name: 'Alice' })).toBeInTheDocument()
  })

  it('shows empty-state fallbacks for a user with no email, login, or activity', async () => {
    const noData = [makeUser({ id: 'u1', email: null, last_login_at: null, last_message_at: null, message_count: 0 })]
    usersRpc({
      admin_list_users: { data: noData, error: null },
      admin_get_user_history: { data: [], error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(within(screen.getByText('Alice').closest('tr') as HTMLTableRowElement).getByRole('button', { name: /Alice/ }))

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(within(dialog).getByText(/No email on file/)).toBeInTheDocument()
    expect(within(dialog).getAllByText('Never')).toHaveLength(2) // last login + last activity
    expect(within(dialog).getByText('Not in any channels.')).toBeInTheDocument()
    expect(await within(dialog).findByText('No moderation history.')).toBeInTheDocument()
  })

  it('lists channel memberships with character names and blocked badges', async () => {
    const withChannels = [makeUser({
      id: 'u1',
      channels: [
        { name: 'Strahd', character_name: 'Aragorn', joined_at: '2026-01-01', is_blocked: false, is_active_player: true },
        { name: 'Loot', character_name: '', joined_at: '2026-02-01', is_blocked: true, is_active_player: false },
      ],
    })]
    usersRpc({
      admin_list_users: { data: withChannels, error: null },
      admin_get_user_history: { data: [], error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(within(screen.getByText('Alice').closest('tr') as HTMLTableRowElement).getByRole('button', { name: /Alice/ }))

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(within(dialog).getByText(/Strahd — Aragorn/)).toBeInTheDocument()
    expect(within(dialog).getByText('Blocked')).toBeInTheDocument()
    expect(within(dialog).getByText('Blocked from 1 channel')).toBeInTheDocument()
  })

  it('shows moderation history with reasons', async () => {
    usersRpc({
      admin_list_users: { data: users, error: null },
      admin_get_user_history: { data: [{ id: 'h1', action: 'suspend_user', reason: 'Spamming', admin_name: 'Root', created_at: '2026-02-01T00:00:00Z' }], error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(await within(dialog).findByText('Suspended')).toBeInTheDocument()
    expect(within(dialog).getByText(/by Root/)).toBeInTheDocument()
    expect(within(dialog).getByText('Spamming')).toBeInTheDocument()
  })

  it('shows an error message when history fetch fails but keeps the modal usable', async () => {
    usersRpc({
      admin_list_users: { data: users, error: null },
      admin_get_user_history: { data: null, error: new Error('nope') },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(await within(dialog).findByText('nope')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('handles a rejected history RPC without leaving the modal stuck loading', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    usersRpc({
      admin_list_users: { data: users, error: null },
      admin_get_user_history: () => Promise.reject(new Error('boom')),
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')

    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    expect(await within(dialog).findByText('Failed to load audit history.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('closes the modal via the close button', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    expect(screen.getByRole('dialog', { name: 'Alice' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Alice' })).getByRole('button', { name: 'Close options' }))
    expect(screen.queryByRole('dialog', { name: 'Alice' })).not.toBeInTheDocument()
  })

  it('does not suspend when the reason sheet is cancelled', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    const sheet = screen.getByRole('dialog', { name: 'Suspend Alice?' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Suspend Alice?' })).not.toBeInTheDocument()
    expect(
      vi.mocked(supabase.rpc).mock.calls.filter(([fn]) => fn === 'admin_suspend_user')
    ).toHaveLength(0)
  })

  it('suspends user with trimmed reason and updates status UI', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    const sheet = screen.getByRole('dialog', { name: 'Suspend Alice?' })
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: '  Spamming  ' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Suspend' }))

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_suspend_user', {
        p_user_id: 'u1',
        p_suspend: true,
        p_reason: 'Spamming',
      })
    })

    expect(within(screen.getByRole('dialog', { name: 'Alice' })).getByRole('button', { name: 'Unsuspend' })).toBeInTheDocument()
  })

  it('un-suspends a user from the modal', async () => {
    const suspended = [makeUser({ id: 'u1', is_suspended: true })]
    usersRpc({
      admin_list_users: { data: suspended, error: null },
      admin_get_user_history: { data: [], error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unsuspend' }))

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Unsuspend Alice?' })).getByRole('button', { name: 'Unsuspend' }))

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_suspend_user', {
        p_user_id: 'u1',
        p_suspend: false,
        p_reason: 'No reason provided',
      })
    })

    expect(within(screen.getByRole('dialog', { name: 'Alice' })).getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('shows a toast when suspend action fails', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    usersRpc({
      admin_list_users: { data: users, error: null },
      admin_get_user_history: { data: [], error: null },
      admin_suspend_user: { data: null, error: new Error('nope') },
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Suspend Alice?' })).getByRole('button', { name: 'Suspend' }))

    await waitFor(() => {
      expect(addToast).toHaveBeenCalledWith('Failed to suspend user.', 'error')
    })
  })

  it('caps the suspend reason at input via maxLength', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await openUserModal('Alice')
    const dialog = screen.getByRole('dialog', { name: 'Alice' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    const input = within(screen.getByRole('dialog', { name: 'Suspend Alice?' })).getByLabelText('Reason')
    expect(input).toHaveAttribute('maxLength', '200')
    expect(
      vi.mocked(supabase.rpc).mock.calls.filter(([fn]) => fn === 'admin_suspend_user')
    ).toHaveLength(0)
  })

  it('rejects saving a limit below 10 with an inline error and no toast', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))
    const input = await screen.findByLabelText('Maximum Channels per user')
    fireEvent.change(input, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Maximum channels per user must be at least 10.')
    expect(error).toHaveAttribute('id', 'max-channels-error')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'max-channels-error')
    expect(input).toHaveValue(5)
    expect(addToast).not.toHaveBeenCalled()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('clears the channel-limit error once the admin edits the value', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))
    const input = await screen.findByLabelText('Maximum Channels per user')
    fireEvent.change(input, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Maximum channels per user must be at least 10.')

    fireEvent.change(input, { target: { value: '12' } })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('saves a valid limit via app_settings upsert', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    const mockUpsert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(supabase.from).mockReturnValue({ upsert: mockUpsert } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))
    const input = await screen.findByLabelText('Maximum Channels per user')
    fireEvent.change(input, { target: { value: '15' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith(
        [{ key: 'max_channels_per_user', value: 15 }],
        { onConflict: 'key' }
      )
      expect(addToast).toHaveBeenCalledWith('Channel limit updated. Existing members are kept in their channels.', 'success')
    })
  })

  it('shows error state when RPCs fail', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      return Promise.resolve({ data: null, error: new Error('DB down') })
    }) as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load admin data.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' }).className).toContain('min-h-11')
    // The tables must not understudy the failure with their empty states.
    expect(screen.queryByText('No users found.')).not.toBeInTheDocument()
  })

  it('keeps the independently loaded tabs usable when the admin data fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: archived, error: null })
      if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
      return Promise.resolve({ data: null, error: new Error('DB down') })
    }) as any)

    render(<MemoryRouter><AdminView /></MemoryRouter>)

    expect(await screen.findByText('Failed to load admin data.')).toBeInTheDocument()

    const nav = () => within(screen.getByRole('navigation', { name: 'Admin sections' }))

    switchToArchivedTab()
    expect(await screen.findByText('Winter Archive')).toBeInTheDocument()

    fireEvent.click(nav().getByRole('tab', { name: 'Settings' }))
    expect(await screen.findByLabelText('Maximum Channels per user')).toBeInTheDocument()

    // Back on a data tab, the error and its way forward are still there.
    fireEvent.click(nav().getByRole('tab', { name: 'Users' }))
    expect(await screen.findByText('Failed to load admin data.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('retries the failed load and renders the data', async () => {
    let listUsersCalls = 0
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_users') {
        listUsersCalls += 1
        if (listUsersCalls === 1) return Promise.resolve({ data: null, error: new Error('DB down') })
        return Promise.resolve({ data: users, error: null })
      }
      if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
      if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: null, error: null })
    }) as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Failed to load admin data.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Alice')).toBeInTheDocument()
    expect(screen.queryByText('Failed to load admin data.')).not.toBeInTheDocument()
  })

  it('captures a broken admin_list_users (42804) so the admin screen is unusable', async () => {
    const apiError = { code: '42804', message: 'structure of query does not match function result type' }
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_users') return Promise.resolve({ data: null, error: apiError })
      return Promise.resolve({ data: null, error: null })
    }) as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load admin data.')).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
    expect(screen.queryByText('Curse of Strahd')).not.toBeInTheDocument()
  })

  it('redirects non-admin users away', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'u1' } as any,
      profile: { id: 'u1', server_admin: false } as any,
    } as any)

    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: null, error: null })
    }) as any)

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminView />} />
          <Route path="/" element={<BackProbe />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.queryByText('Server Admin')).not.toBeInTheDocument()
  })

  it('replaces the redirect to lobby so back from the lobby does not re-enter admin', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'u1' } as any,
      profile: { id: 'u1', server_admin: false } as any,
    } as any)

    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: null, error: null })
    }) as any)

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminView />} />
          <Route path="/" element={<BackProbe />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByTestId('back-probe')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('back-probe'))
    expect(screen.getByTestId('back-probe')).toBeInTheDocument()
  })

  it('uses the configured limit for the input default', async () => {
    vi.mocked(useAppSetting).mockReturnValue({ value: 12, loading: false, error: null, refresh: vi.fn() } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))
    expect(await screen.findByLabelText('Maximum Channels per user')).toHaveValue(12)
  })

  it('renders the image upload settings with the configured values', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))

    const enabledToggle = await screen.findByLabelText('Allow image uploads (channel avatars)')
    expect(enabledToggle).not.toBeChecked()
    expect(screen.getByLabelText('Maximum image size (MB)')).toHaveValue(5)
    expect(screen.getByLabelText('Auto-delete images older than (days)')).toHaveValue(0)
  })

  it('saves image upload settings via app_settings upsert', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    const mockUpsert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(supabase.from).mockReturnValue({ upsert: mockUpsert } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))

    fireEvent.click(await screen.findByLabelText('Allow image uploads (channel avatars)'))
    fireEvent.change(screen.getByLabelText('Maximum image size (MB)'), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText('Auto-delete images older than (days)'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Image Settings' }))

    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalledWith(
        [
          { key: 'image_uploading_enabled', value: true },
          { key: 'image_max_size_mb', value: 8 },
          { key: 'image_retention_days', value: 30 },
        ],
        { onConflict: 'key' }
      )
      expect(addToast).toHaveBeenCalledWith('Image upload settings updated.', 'success')
    })
  })

  it('rejects an out-of-range image size with an inline error and no toast', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    const mockUpsert = vi.fn()
    vi.mocked(supabase.from).mockReturnValue({ upsert: mockUpsert } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))

    await screen.findByLabelText('Allow image uploads (channel avatars)')
    const input = screen.getByLabelText('Maximum image size (MB)')
    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Image Settings' }))

    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Maximum image size must be between 1 and 50 MB.')
    expect(error).toHaveAttribute('id', 'image-max-size-error')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'image-max-size-error')
    expect(input).toHaveValue(0)
    expect(addToast).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('rejects an out-of-range image retention with an inline error and no toast', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    const mockUpsert = vi.fn()
    vi.mocked(supabase.from).mockReturnValue({ upsert: mockUpsert } as any)

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }))

    await screen.findByLabelText('Allow image uploads (channel avatars)')
    const input = screen.getByLabelText('Auto-delete images older than (days)')
    fireEvent.change(input, { target: { value: '400' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Image Settings' }))

    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Image retention must be between 0 and 365 days.')
    expect(error).toHaveAttribute('id', 'image-retention-error')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'image-retention-error')
    expect(input).toHaveValue(400)
    expect(addToast).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('wraps the users table in a horizontally scrollable container', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    const table = await screen.findByRole('table')
    expect(table.parentElement).toHaveClass('overflow-x-auto')
  })

  it('wraps the channels table in a horizontally scrollable container', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()

    const table = await screen.findByRole('table')
    expect(table.parentElement).toHaveClass('overflow-x-auto')
  })

  it('sorts users by channel count ascending and toggles to descending', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    const channelsHeader = screen.getAllByRole('columnheader', { name: 'Channels' })[0]

    fireEvent.click(within(channelsHeader).getByRole('button', { name: 'Channels' }))
    expect(channelsHeader).toHaveAttribute('aria-sort', 'ascending')
    let rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('bob@example.com')).toBeInTheDocument()

    fireEvent.click(within(channelsHeader).getByRole('button', { name: /Channels/ }))
    expect(channelsHeader).toHaveAttribute('aria-sort', 'descending')
    rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('Alice')).toBeInTheDocument()
  })

  it('sorts channels by member count ascending', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    switchToChannelsTab()

    fireEvent.click(within(await screen.findByRole('columnheader', { name: 'Members' })).getByRole('button', { name: 'Members' }))
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('Empty')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Curse of Strahd')).toBeInTheDocument()
  })

  it('shows a sort indicator on the active column', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    const nameHeader = screen.getAllByRole('columnheader', { name: /Name/ })[0]
    expect(nameHeader.textContent).toContain('▲')
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
  })

  it('exposes sortable headers as keyboard-operable buttons with aria-sort on the column', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    const nameHeader = screen.getAllByRole('columnheader', { name: /Name/ })[0]
    const sortButton = within(nameHeader).getByRole('button', { name: /Name/ })
    expect(sortButton.tagName).toBe('BUTTON')
    expect(sortButton).toHaveClass('focus:ring-2', 'focus:ring-inset')
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(sortButton)
    expect(nameHeader).toHaveAttribute('aria-sort', 'descending')
  })

  it('filters users by search text on name and email', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.change(screen.getByPlaceholderText('Search by name or email…'), { target: { value: 'bob' } })
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  })

  it('shows an empty state when search matches nothing', async () => {
    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.change(screen.getByPlaceholderText('Search by name or email…'), { target: { value: 'zzz' } })
    expect(screen.getByText('No users match your search.')).toBeInTheDocument()
  })

  it('filters users to the Suspended status', async () => {
    const mixed = [
      makeUser({ id: 'u1', is_suspended: true }),
      makeUser({ id: 'u2', display_name: 'Bob', email: 'bob@x', is_suspended: false, last_login_at: '2026-03-01T00:00:00Z' }),
    ]
    usersRpc({
      admin_list_users: { data: mixed, error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('button', { name: 'Suspended', pressed: false }))

    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.queryByText('Bob')).not.toBeInTheDocument()
  })

  it('filters users to Inactive based on stale or missing login', async () => {
    const now = Date.now()
    const days = 31 * 24 * 60 * 60 * 1000
    const mixed = [
      makeUser({ id: 'u1', display_name: 'Alice', email: 'a@x', last_login_at: new Date(now - days).toISOString() }),
      makeUser({ id: 'u2', display_name: 'Never', email: 'n@x', last_login_at: null }),
      makeUser({ id: 'u3', display_name: 'Recent', email: 'r@x', last_login_at: new Date(now - 1000).toISOString() }),
    ]
    usersRpc({
      admin_list_users: { data: mixed, error: null },
    })

    render(
      <MemoryRouter>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    fireEvent.click(screen.getByRole('button', { name: 'Inactive', pressed: false }))

    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Never')).toBeInTheDocument()
    expect(screen.queryByText('Recent')).not.toBeInTheDocument()
  })

  it('opens the user modal from a ?user= deep link', async () => {
    render(
      <MemoryRouter initialEntries={['/admin?user=u2']}>
        <AdminView />
      </MemoryRouter>
    )

    const dialog = await screen.findByRole('dialog', { name: 'bob@example.com' })
    expect(within(dialog).getByText(/verified/)).toBeInTheDocument()
  })

  it('ignores a ?user= deep link that matches no loaded user', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    render(
      <MemoryRouter initialEntries={['/admin?user=nope']}>
        <AdminView />
      </MemoryRouter>
    )

    await screen.findByText('Total Users')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(addToast).toHaveBeenCalledWith('That user could not be found. They may have deleted their account.', 'error')
    })
  })

  it('consumes the ?user= deep link when the modal closes', async () => {
    let currentSearch = ''
    function SearchProbe() {
      currentSearch = useLocation().search
      return null
    }
    render(
      <MemoryRouter initialEntries={['/admin?user=u1']}>
        <Routes>
          <Route path="/admin" element={<><AdminView /><SearchProbe /></>} />
        </Routes>
      </MemoryRouter>
    )

    await screen.findByRole('dialog', { name: 'Alice' })
    fireEvent.click(screen.getByRole('button', { name: 'Close options' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(currentSearch).toBe('')
  })

  it('does not carry a consumed ?user= into later console writes', async () => {
    const router = createMemoryRouter(
      [{ path: '/admin', element: <AdminView /> }],
      { initialEntries: ['/admin?tab=reports&user=u1'] },
    )
    render(<RouterProvider router={router} />)

    await screen.findByRole('dialog', { name: 'Alice' })
    fireEvent.click(screen.getByRole('button', { name: 'Close options' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(router.state.location.search).not.toContain('user=')

    // A later write rebuilds the query from scratch; the consumed link must not
    // ride along, or a reload would reopen the modal.
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('tab', { name: 'Channels' })
    )
    await waitFor(() => expect(router.state.location.search).toBe('?tab=channels'))
  })
})

  describe('listing surface (#674)', () => {
  // Own setup: this block sits outside the main describe whose beforeEach
  // supplies the auth and app-setting mocks.
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAppSetting).mockImplementation((key: string, fallback: any) => {
      const map: Record<string, unknown> = {
        max_channels_per_user: 10,
        image_uploading_enabled: false,
        image_max_size_mb: 5,
        image_retention_days: 0,
      }
      return { value: map[key] ?? fallback, loading: false, error: null, refresh: vi.fn() }
    })
    vi.mocked(useAuth).mockReturnValue(adminUser as any)
    defaultRpc()
  })

  const openChannelsTab = async () => {
    const nav = await screen.findByRole('navigation', { name: 'Admin sections' })
    fireEvent.click(within(nav).getByRole('tab', { name: 'Channels' }))
    await screen.findByText('Curse of Strahd')
  }

  it('splits the total into listed and private', async () => {
    defaultRpc()
    render(<MemoryRouter><AdminView /></MemoryRouter>)

    expect(await screen.findByText('1 listed · 1 private')).toBeInTheDocument()
  })

  it('badges each channel with its listing state and pending count', async () => {
    defaultRpc()
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await openChannelsTab()

    // c1 is a live listing with one pending application.
    const listedRow = screen.getByText('Curse of Strahd').closest('tr') as HTMLTableRowElement
    expect(within(listedRow).getByText('Listed')).toBeInTheDocument()
    expect(within(listedRow).getByText('1')).toBeInTheDocument()

    // c2 is private and orphaned; both are shown so the two states never blur.
    const privateRow = screen.getByText('Empty').closest('tr') as HTMLTableRowElement
    expect(within(privateRow).getByText('Private')).toBeInTheDocument()
    expect(within(privateRow).getByText('Orphaned')).toBeInTheDocument()
  })

  it('filters the table to listed or private channels', async () => {
    defaultRpc()
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await openChannelsTab()

    fireEvent.click(screen.getByRole('button', { name: 'Private' }))
    expect(screen.getByText('Empty')).toBeInTheDocument()
    expect(screen.queryByText('Curse of Strahd')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Listed' }))
    expect(screen.getByText('Curse of Strahd')).toBeInTheDocument()
    expect(screen.queryByText('Empty')).not.toBeInTheDocument()
  })

  it('does not double-submit a takedown while one is in flight', async () => {
    let resolveTakedown!: (value: { error: null }) => void
    const pending = new Promise<{ error: null }>((resolve) => {
      resolveTakedown = resolve
    })
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_takedown_channel') return pending
      return Promise.resolve({ data: [], error: null })
    }) as any)
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await openChannelsTab()

    fireEvent.click(screen.getByRole('button', { name: 'Take down' }))
    const confirm = screen.getByRole('button', { name: 'Take down listing' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    // The confirm is disabled while the first request is in flight, so a second
    // tap cannot write a second audit_logs row.
    await waitFor(() => expect(confirm).toBeDisabled())
    await act(async () => {
      resolveTakedown({ error: null })
      await pending
    })
    expect(
      vi.mocked(supabase.rpc).mock.calls.filter(([fn]) => fn === 'admin_takedown_channel'),
    ).toHaveLength(1)
  })

  it('takes a listing down and restores it from the console', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    defaultRpc()
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await openChannelsTab()

    fireEvent.click(screen.getByRole('button', { name: 'Take down' }))
    fireEvent.change(screen.getByLabelText('Why is this listing being removed?'), {
      target: { value: 'spam listing' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Take down listing' }))

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith('admin_takedown_channel', {
        p_channel_id: 'c1',
        p_reason: 'spam listing',
      }),
    )
    // The row reflects the new state without a refetch — and can be undone.
    expect(await screen.findByText('Taken down')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take down' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith('admin_restore_channel_listing', {
        p_channel_id: 'c1',
      }),
    )
    expect(await screen.findByText('Listed')).toBeInTheDocument()
  })
})

const makeReport = (over: Record<string, unknown> = {}) => ({
  id: 'r1', reporter_id: 'u1', reporter_display_name: 'Alice', reported_user_id: 'u2',
  reported_display_name: 'Bob', channel_id: 'c1', channel_name: 'Curse of Strahd', message_id: 'm1',
  reason: 'Inappropriate content', status: 'pending',
  created_at: '2026-03-03T00:00:00Z', updated_at: '2026-03-03T00:00:00Z',
  ...over,
})

const defaultRpc = () => {
  vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
    if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
    if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
    if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
    if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 1048576, error: null })
    if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_get_user_history') return Promise.resolve({ data: [], error: null })
    return Promise.resolve({ data: null, error: null })
  }) as any)
}

// Users-focused mock: supplies the empty arrays the loader requires so a
// custom users payload doesn't trip the malformed-payload guard.
const usersRpc = (overrides: Record<string, any>) => {
  vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
    if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
    if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
    if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
    if (overrides[fn] !== undefined) {
      // Allow function overrides so a rejection is created at call time
      // instead of eagerly (which Vitest flags as an unhandled rejection).
      const value = overrides[fn]
      return typeof value === 'function' ? Promise.resolve().then(() => value()) : Promise.resolve(value)
    }
    return Promise.resolve({ data: null, error: null })
  }) as any)
}

// Reports-focused mock: supplies the reports payload under test and empty
// users/channels so the loader's malformed-payload guard stays happy.
const reportsRpc = (reportData: any[], overrides: Record<string, any> = {}) => {
  vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
    if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
    if (fn === 'admin_list_users') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reportData, error: null })
    if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
    if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
    if (overrides[fn] !== undefined) {
      const value = overrides[fn]
      return typeof value === 'function' ? Promise.resolve().then(() => value()) : Promise.resolve(value)
    }
    return Promise.resolve({ data: null, error: null })
  }) as any)
}

// Admin-channel mock for the #674 listing actions: like reportsRpc but with the
// channels payload supplied, since the takedown affordance depends on it.
const takedownRpc = (reportData: any[], channelData: any[] = channels) => {
  vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
    if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
    if (fn === 'admin_list_users') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_channels') return Promise.resolve({ data: channelData, error: null })
    if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reportData, error: null })
    if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
    if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
    return Promise.resolve({ data: null, error: null })
  }) as any)
}

// Archived-focused mock: supplies the archived payload under test and empty
// users/channels so the loader's malformed-payload guard stays happy.
const archivedRpc = (archivedData: any[], overrides: Record<string, any> = {}) => {
  vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
    if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
    if (fn === 'admin_list_users') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
    if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
    if (overrides[fn] !== undefined) {
      const value = overrides[fn]
      return typeof value === 'function' ? Promise.resolve().then(() => value()) : Promise.resolve(value)
    }
    if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: archivedData, error: null })
    return Promise.resolve({ data: null, error: null })
  }) as any)
}

const archived = [
  { id: 'a1', name: 'Winter Archive', game_system: 'shadowdark', gm_id: 'u1', gm_display_name: 'Gina GM', gm_email: 'gina@example.com', member_count: 3, player_characters: ['Tom', 'Cora'], created_at: '2026-01-01T00:00:00Z', last_message_at: '2026-02-01T00:00:00Z' },
  { id: 'a2', name: 'Orphaned Archive', game_system: 'none', gm_id: null, gm_display_name: null, gm_email: null, member_count: 0, player_characters: [], created_at: '2026-03-01T00:00:00Z', last_message_at: null },
  { id: 'a3', name: 'Nameless GM Archive', game_system: 'none', gm_id: 'u9', gm_display_name: null, gm_email: 'noname@example.com', member_count: 1, player_characters: ['Zed'], created_at: '2026-04-01T00:00:00Z', last_message_at: null },
]

const switchToReportsTab = async () => {
  await screen.findByRole('navigation', { name: 'Admin sections' })
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('tab', { name: 'Reports' })
  )
}

describe('AdminView copy opted-in emails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAppSetting).mockImplementation(((key: string, fallback: any) => {
      const map: Record<string, any> = {
        max_channels_per_user: 10,
        image_uploading_enabled: false,
        image_max_size_mb: 5,
        image_retention_days: 0,
      }
      return { value: map[key] ?? fallback, loading: false, error: null, refresh: vi.fn() }
    }) as any)
    // jsdom lacks a clipboard implementation (and isSecureContext is false),
    // so stub both to exercise the navigator.clipboard path.
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    })
    vi.mocked(useAuth).mockReturnValue(adminUser as any)
    usersRpc({})
  })

  it('disables the copy button when nobody has opted in', async () => {
    usersRpc({ admin_list_users: { data: [makeUser({ email_opt_in: false })] } })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument())
    const copyButton = screen.getByRole('button', { name: 'Copy opted-in emails' })
    expect(copyButton).toBeDisabled()
    // Disabled state explains itself.
    expect(copyButton).toHaveAccessibleDescription('No users have opted in to email updates yet.')
  })

  it('copies the opt-in list newline-joined onto the clipboard and toasts', async () => {
    usersRpc({
      admin_list_users: {
        data: [
          makeUser({ id: 'u1', email: 'a@x', email_opt_in: true }),
          makeUser({ id: 'u2', display_name: 'Bob', email: 'b@x', email_opt_in: false }),
          makeUser({ id: 'u3', display_name: 'Cara', email: null, email_opt_in: true }), // opted in but no address
        ],
      },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Copy opted-in emails' }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('a@x')
    })
    expect(useToast().addToast).toHaveBeenCalledWith('Copied 1 opted-in emails.', 'success')
  })

  it('copies multiple opted-in users one per line', async () => {
    usersRpc({
      admin_list_users: {
        data: [
          makeUser({ id: 'u1', email: 'a@x', email_opt_in: true }),
          makeUser({ id: 'u2', display_name: 'Bob', email: 'b@x', email_opt_in: true }),
        ],
      },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Copy opted-in emails' }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('a@x\nb@x')
    })
  })

  it('toasts a failure when the clipboard write rejects', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('denied'))
    usersRpc({
      admin_list_users: { data: [makeUser({ email: 'a@x', email_opt_in: true })] },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Copy opted-in emails' }))
    await waitFor(() => {
      expect(useToast().addToast).toHaveBeenCalledWith('Failed to copy opted-in emails.', 'error')
    })
  })

  it('renders the reports tab with reporter, reported user, reason, and status', async () => {
    reportsRpc([makeReport({ id: 'r1' })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    const reason = await screen.findByText('Inappropriate content')
    const row = reason.closest('tr') as HTMLTableRowElement
    expect(within(row).getByText('Alice')).toBeInTheDocument()
    expect(within(row).getByText('Bob')).toBeInTheDocument()
    expect(within(row).getByText('Open')).toBeInTheDocument()
  })

  it('shows the reports empty state', async () => {
    reportsRpc([])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    expect(await screen.findByText('No abuse reports yet.')).toBeInTheDocument()
  })

  it('sizes the report actions to 44px touch targets (issue #561)', async () => {
    reportsRpc([makeReport({ id: 'r1' })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    // switchToReportsTab only switched tabs; wait for the (async) report row
    // actions before asserting, otherwise CI timing races the data fetch.
    await screen.findByRole('button', { name: 'View message' })
    for (const name of ['View message', 'Suspend', 'Resolve', 'Dismiss']) {
      expect(screen.getByRole('button', { name }).className).toContain('min-h-11')
    }
  })

  it('suspends the reported user from a report and marks it actioned', async () => {
    reportsRpc([makeReport({ id: 'r1', reported_user_id: 'u2' })], {
      admin_suspend_user: { data: null, error: null },
      admin_resolve_abuse_report: { data: null, error: null },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Suspend Bob?')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'harassment' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_suspend_user', {
        p_user_id: 'u2',
        p_suspend: true,
        p_reason: 'harassment',
      })
    })
    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_resolve_abuse_report', {
        p_report_id: 'r1',
        p_status: 'resolved',
      })
    })
    expect(useToast().addToast).toHaveBeenCalledWith('User suspended and report marked actioned.', 'success')
  })

  it('marks a report actioned without suspending', async () => {
    reportsRpc([makeReport({ id: 'r1' })], { admin_resolve_abuse_report: { data: null, error: null } })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }))

    // #855: closing a report asks first.
    const dialog = await screen.findByRole('dialog', { name: 'Mark this report actioned?' })
    expect(supabase.rpc).not.toHaveBeenCalledWith('admin_resolve_abuse_report', expect.anything())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resolve report' }))

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_resolve_abuse_report', {
        p_report_id: 'r1',
        p_status: 'resolved',
      })
    })
    expect(useToast().addToast).toHaveBeenCalledWith('Report marked actioned.', 'success')
    expect(await screen.findByText('Actioned')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument()
  })

  it('dismisses a report', async () => {
    reportsRpc([makeReport({ id: 'r1' })], { admin_resolve_abuse_report: { data: null, error: null } })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }))
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Dismiss this report?' }))
        .getByRole('button', { name: 'Dismiss report' }),
    )

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('admin_resolve_abuse_report', {
        p_report_id: 'r1',
        p_status: 'dismissed',
      })
    })
    expect(useToast().addToast).toHaveBeenCalledWith('Report dismissed.', 'success')
  })

  it('does not change a report when the confirmation is cancelled', async () => {
    reportsRpc([makeReport({ id: 'r1' })], { admin_resolve_abuse_report: { data: null, error: null } })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }))
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Mark this report actioned?' }))
        .getByRole('button', { name: 'Cancel' }),
    )

    expect(screen.queryByRole('dialog', { name: 'Mark this report actioned?' })).not.toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalledWith('admin_resolve_abuse_report', expect.anything())
    expect(screen.getByText('Open')).toBeInTheDocument()
  })

  it('toasts when resolving a report fails and keeps it open', async () => {
    reportsRpc([makeReport({ id: 'r1' })], { admin_resolve_abuse_report: { data: null, error: new Error('nope') } })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }))
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Mark this report actioned?' }))
        .getByRole('button', { name: 'Resolve report' }),
    )

    await waitFor(() => {
      expect(useToast().addToast).toHaveBeenCalledWith('Failed to update report.', 'error')
    })
    expect(screen.getByText('Open')).toBeInTheDocument()
  })

  it('disables Suspend when the report has no reported user', async () => {
    reportsRpc([makeReport({ reported_user_id: null, reported_display_name: null })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    expect(await screen.findByRole('button', { name: 'Suspend' })).toBeDisabled()
  })

  it('opens the reported message for inspection', async () => {
    reportsRpc([makeReport({ id: 'r1', message_id: 'm1' })], {
      admin_read_message: {
        data: [{
          id: 'm1', channel_id: 'c1', channel_name: 'Curse of Strahd', sender_id: 'u2',
          sender_display_name: 'Bob', type: 'regular', content: 'the reported words',
          is_deleted: false, created_at: '2026-03-02T00:00:00Z',
        }],
        error: null,
      },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'View message' }))

    expect(await screen.findByText('the reported words')).toBeInTheDocument()
    expect(supabase.rpc).toHaveBeenCalledWith('admin_read_message', { p_message_id: 'm1' })
  })

  it('treats a report with no message as a listing report', async () => {
    takedownRpc([makeReport({ message_id: null })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    // Nothing to open as a message: the channel is the subject instead.
    expect(screen.queryByRole('button', { name: 'View message' })).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'View channel' })).toHaveAttribute(
      'href',
      '/admin/channels/c1',
    )
  })

  it('takes a reported listing down with the reason, and shows the new state', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    takedownRpc([makeReport({ message_id: null })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Take down' }))
    fireEvent.change(screen.getByLabelText('Why is this listing being removed?'), {
      target: { value: 'Recruiting for a paid game' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Take down listing' }))

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith('admin_takedown_channel', {
        p_channel_id: 'c1',
        p_reason: 'Recruiting for a paid game',
      }),
    )
    expect(addToast).toHaveBeenCalledWith('Listing taken down.', 'success')
  })

  it('does not offer a takedown when the reported listing is already private', async () => {
    takedownRpc([makeReport({ message_id: null, channel_id: 'c2', channel_name: 'Empty' })])
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    // Taking down a private channel is a no-op the RPC reports as success.
    expect(await screen.findByRole('link', { name: 'View channel' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take down' })).not.toBeInTheDocument()
  })

  it('shows a toast when loading the reported message fails', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    reportsRpc([makeReport({ id: 'r1', message_id: 'm1' })], {
      admin_read_message: () => { throw new Error('offline') },
    })
    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await switchToReportsTab()

    fireEvent.click(await screen.findByRole('button', { name: 'View message' }))

    await waitFor(() => {
      expect(addToast).toHaveBeenCalledWith('Failed to load the reported message.', 'error')
    })
  })
})

describe('console state (#788)', () => {
  // This block sits outside the main describe whose beforeEach supplies the
  // auth and app-setting mocks.
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAppSetting).mockImplementation((key: string, fallback: any) => {
      const map: Record<string, unknown> = {
        max_channels_per_user: 10,
        image_uploading_enabled: false,
        image_max_size_mb: 5,
        image_retention_days: 0,
      }
      return { value: map[key] ?? fallback, loading: false, error: null, refresh: vi.fn() }
    })
    vi.mocked(useAuth).mockReturnValue(adminUser as any)
    defaultRpc()
  })

  const openChannelsTab = () =>
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Admin sections' })).getByRole('tab', { name: 'Channels' })
    )

  it('opens the channels table most-recently-active first, never-active last', async () => {
    // DAMP literals: names sort against the recency order, so a name-ascending
    // default would show Alpha first.
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      if (fn === 'admin_list_users') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({
        data: [
          { ...channels[0], id: 'c1', name: 'Alpha', last_message_at: null },
          { ...channels[0], id: 'c2', name: 'Zulu', last_message_at: '2026-02-01T00:00:00Z' },
          { ...channels[0], id: 'c3', name: 'Mike', last_message_at: '2026-03-01T00:00:00Z' },
        ],
        error: null,
      })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_get_image_storage_bytes') return Promise.resolve({ data: 0, error: null })
      if (fn === 'admin_list_archived_channels') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: null, error: null })
    }) as any)

    render(<MemoryRouter><AdminView /></MemoryRouter>)
    await screen.findByText('Total Channels')
    openChannelsTab()
    await screen.findByText('Mike')

    const names = screen.getAllByRole('link', { name: /^Open .* read-only$/ })
      .map(link => link.textContent)
    expect(names).toEqual(['Mike', 'Zulu', 'Alpha'])
    expect(screen.getByRole('columnheader', { name: /Last Active/ })).toHaveAttribute('aria-sort', 'descending')
  })

  it('restores the tab, filters, and sort from the URL', async () => {
    render(
      <MemoryRouter initialEntries={['/admin?tab=channels&listing=listed&cSort=name&cDir=asc']}>
        <AdminView />
      </MemoryRouter>
    )

    expect(await screen.findByText('Curse of Strahd')).toBeInTheDocument()
    // Channels tab, not Users.
    expect(screen.queryByLabelText('Search users')).not.toBeInTheDocument()
    const listingFilter = screen.getByRole('group', { name: 'Filter channels by listing' })
    expect(within(listingFilter).getByRole('button', { name: 'Listed' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending')
  })

  it('writes the console state to the URL and hands it to the channel view', async () => {
    let currentSearch = ''
    let channelState: unknown = null
    function ConsoleProbe() {
      currentSearch = useLocation().search
      return null
    }
    function ChannelProbe() {
      channelState = useLocation().state
      return <div>channel stub</div>
    }

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<><AdminView /><ConsoleProbe /></>} />
          <Route path="/admin/channels/:id" element={<ChannelProbe />} />
        </Routes>
      </MemoryRouter>
    )

    await screen.findByText('Alice')
    openChannelsTab()
    await screen.findByText('Curse of Strahd')

    // The Channels tab is now part of the console's own URL.
    await waitFor(() => expect(currentSearch).toBe('?tab=channels'))

    fireEvent.click(screen.getByRole('link', { name: 'Open Curse of Strahd read-only' }))
    expect(await screen.findByText('channel stub')).toBeInTheDocument()
    expect(channelState).toEqual({ adminSearch: '?tab=channels' })
  })

  it('adopts a console URL that changed under it, like browser Back', async () => {
    const router = createMemoryRouter(
      [{ path: '/admin', element: <AdminView /> }],
      { initialEntries: ['/admin?tab=channels&listing=listed&cSort=name&cDir=asc'] },
    )
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Curse of Strahd')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listed' })).toHaveAttribute('aria-pressed', 'true')

    // Record every URL the entry takes, not just the last one: a stale write
    // that is corrected a moment later still overwrites the history entry.
    const seen: string[] = []
    const unsubscribe = router.subscribe(state => { seen.push(state.location.search) })

    // The address bar moves to another console view while the component stays
    // mounted — what Back/Forward between two /admin entries does.
    await act(async () => { await router.navigate('/admin?tab=reports') })

    // The Reports tab is adopted instead of the retained Channels view, and the
    // mirror effect must not rewrite the new entry with the stale state.
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Filter channels by listing' })).toBeNull(),
    )
    unsubscribe()
    expect(router.state.location.search).toBe('?tab=reports')
    expect(seen).not.toContain('?tab=channels&listing=listed&cSort=name&cDir=asc')
  })

  it('strips a URL with nothing to track and still mirrors the next change', async () => {
    // Reached by navigating WHILE mounted, not by a mount that already carries
    // the param: the mount path initializes the applied marker and never runs
    // the "nothing to adopt" branch.
    const router = createMemoryRouter(
      [{ path: '/admin', element: <AdminView /> }],
      { initialEntries: ['/admin'] },
    )
    render(<RouterProvider router={router} />)
    await screen.findByText('Alice')

    await act(async () => { await router.navigate('/admin?utm_source=newsletter') })

    // The mirror writes only tracked state, so the untracked parameter goes. If
    // the guard were left armed here, this write would be skipped.
    await waitFor(() => expect(router.state.location.search).toBe(''))

    openChannelsTab()
    await waitFor(() => expect(router.state.location.search).toBe('?tab=channels'))
  })

  it('hands the console state to the channel view from a report too', async () => {
    let channelState: unknown = null
    function ChannelProbe() {
      channelState = useLocation().state
      return <div>channel stub</div>
    }

    // A listing report (no message) — that variant offers "View channel".
    reportsRpc([makeReport({ id: 'r1', message_id: null })])
    render(
      <MemoryRouter initialEntries={['/admin?tab=reports']}>
        <Routes>
          <Route path="/admin" element={<AdminView />} />
          <Route path="/admin/channels/:id" element={<ChannelProbe />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(await screen.findByRole('link', { name: 'View channel' }))
    expect(await screen.findByText('channel stub')).toBeInTheDocument()
    expect(channelState).toEqual({ adminSearch: '?tab=reports' })
  })
})

describe('AdminView tab strip (#852)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue(adminUser as any)
    defaultRpc()
  })

  const renderAdmin = () => render(<MemoryRouter><AdminView /></MemoryRouter>)

  // Arrow keys only reach the strip when a tab has focus, and the handler
  // measures the move from the focused tab.
  const press = (name: string, key: string) => {
    const tab = screen.getByRole('tab', { name })
    tab.focus()
    fireEvent.keyDown(tab, { key })
  }

  it('exposes a tablist with one roving stop and labelled panels', async () => {
    renderAdmin()
    await screen.findByText('Alice')

    expect(screen.getByRole('tablist')).toHaveAttribute('tabIndex', '-1')
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('tabIndex', '0')
    expect(screen.getByRole('tab', { name: 'Channels' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Channels' })).toHaveAttribute('tabIndex', '-1')
    expect(screen.getByRole('tabpanel', { name: 'Users' })).toHaveAttribute('id', 'admin-panel-users')
  })

  it('moves focus and selection with the arrow keys, wrapping at the ends', async () => {
    renderAdmin()
    await screen.findByText('Alice')

    press('Users', 'ArrowRight')
    const channelsTab = screen.getByRole('tab', { name: 'Channels' })
    expect(channelsTab).toHaveAttribute('aria-selected', 'true')
    expect(channelsTab).toHaveFocus()

    press('Channels', 'ArrowLeft')
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')

    press('Users', 'ArrowLeft')
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true')
  })

  it('jumps to the ends with Home and End', async () => {
    renderAdmin()
    await screen.findByText('Alice')

    press('Users', 'End')
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true')

    press('Settings', 'Home')
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')
  })

  it('makes an empty panel a keyboard stop', async () => {
    renderAdmin()
    await screen.findByText('Alice')

    fireEvent.click(screen.getByRole('tab', { name: 'Reports' }))
    const panel = await screen.findByRole('tabpanel', { name: 'Reports' })
    expect(panel).toHaveTextContent('No abuse reports yet.')
    // Nothing focusable inside, so the panel itself must take the Tab stop.
    expect(panel).toHaveAttribute('tabindex', '0')
  })
})
