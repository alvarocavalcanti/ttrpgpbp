import { renderHook, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useAdminData } from './useAdminData'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../auth/useAuth'

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}))

vi.mock('../auth/useAuth', () => ({
  useAuth: vi.fn(),
}))

const baseUser = {
  id: 'u1', display_name: 'Alice', email: 'a@x', channel_count: 1, channels: [],
  last_login_at: null, last_message_at: null, message_count: 0, created_at: '',
  is_suspended: false, avatar_url: null, server_admin: false, email_verified: false, provider: null,
}
const baseChannel = { id: 'c1', name: 'Strahd', game_system: 'none', gm_id: 'u1', member_count: 2, created_at: '', last_message_at: null, gm_display_name: 'Alice', human_sender_count: 3, human_message_count: 40, join_mode: 'invite', pending_request_count: 0, listing_takedown_at: null }
const baseReport = {
  id: 'r1', reporter_id: 'u1', reporter_display_name: 'Alice', reported_user_id: 'u2',
  reported_display_name: 'Bob', channel_id: 'c1', channel_name: 'Strahd', message_id: null,
  reason: 'spam', status: 'pending', created_at: '2026-03-03T00:00:00Z', updated_at: '2026-03-03T00:00:00Z',
}

describe('useAdminData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'admin1' } as any,
      profile: { id: 'admin1', display_name: 'Admin' } as any,
    } as any)
  })

  it('fetches users, channels, reports, and storage bytes in parallel', async () => {
    const users = [{ ...baseUser }]
    const channels = [{ ...baseChannel }]
    const reports = [{ ...baseReport }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reports, error: null })
      return Promise.resolve({ data: 2048, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(supabase.rpc).toHaveBeenCalledWith('admin_list_users')
    expect(supabase.rpc).toHaveBeenCalledWith('admin_list_channels')
    expect(supabase.rpc).toHaveBeenCalledWith('admin_list_abuse_reports')
    expect(supabase.rpc).toHaveBeenCalledWith('admin_get_image_storage_bytes')
    expect(result.current.users).toEqual(users)
    expect(result.current.channels).toEqual(channels)
    expect(result.current.reports).toEqual(reports)
    expect(result.current.storageBytes).toBe(2048)
    expect(result.current.error).toBeNull()
  })

  it('surfaces a load error when any admin RPC fails', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: new Error('DB down') } as any)
    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('Failed to load admin data.')
    expect(result.current.users).toEqual([])
  })

  it('recovers a failed load when refetched', async () => {
    let userAttempts = 0
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') {
        userAttempts += 1
        if (userAttempts === 1) return Promise.resolve({ data: null, error: new Error('DB down') })
        return Promise.resolve({ data: [{ ...baseUser }], error: null })
      }
      if (fn === 'admin_list_channels') return Promise.resolve({ data: [], error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 0, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.error).toBe('Failed to load admin data.'))

    act(() => { result.current.refetch() })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
      expect(result.current.users).toEqual([{ ...baseUser }])
      expect(result.current.loading).toBe(false)
    })
  })

  it('does not fetch when not a server admin', () => {
    renderHook(() => useAdminData(false))
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('surfaces a load error instead of crashing on a non-array payload', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: { users: [] }, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Failed to load admin data.')
    expect(result.current.users).toEqual([])
  })

  it('filters null entries out of the users and channels arrays', async () => {
    const users = [{ ...baseUser }]
    const channels = [{ ...baseChannel }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: [null, ...users], error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: [null, ...channels], error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 2048, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.users).toEqual(users)
    expect(result.current.channels).toEqual(channels)
  })

  it('drops rows with malformed fields while valid rows survive', async () => {
    const validUser = { ...baseUser }
    const badUsers = [
      { ...validUser, channel_count: 'many' },
      { ...validUser, id: 'u2', channels: 'not-an-array' },
      { id: 'u3', display_name: 'Bob' },
    ]
    const validChannel = { ...baseChannel }
    const badChannels = [
      { ...validChannel, member_count: null },
      { id: 'c2', name: 'Broken' },
    ]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: [validUser, ...badUsers], error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: [validChannel, ...badChannels], error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 2048, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.users).toEqual([validUser])
    expect(result.current.channels).toEqual([validChannel])
    expect(result.current.error).toBeNull()
  })

  // Day offsets relative to the test run: real timers, runtime-computed ISO
  // dates. Margins (1 vs 10 days) dwarf test duration, so the window is
  // deterministic without freezing the clock.
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  it('counts users and channels created in the last 7 days', async () => {
    const users = [
      { ...baseUser, id: 'u1', created_at: daysAgo(1) },
      { ...baseUser, id: 'u2', created_at: daysAgo(10) },
    ]
    const channels = [
      { ...baseChannel, id: 'c1', created_at: daysAgo(6) },
      { ...baseChannel, id: 'c2', created_at: daysAgo(30) },
    ]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 0, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.newUsers).toBe(1)
    expect(result.current.newChannels).toBe(1)
  })

  it('excludes rows created exactly at the 7-day boundary', async () => {
    // Strict >: a row exactly at the cutoff is out. Any millisecond skew
    // between this timestamp and the hook's own Date.now() only pushes the
    // cutoff later, keeping the row excluded.
    const users = [{ ...baseUser, created_at: daysAgo(7) }]
    const channels = [{ ...baseChannel, created_at: daysAgo(7) }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 0, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.newUsers).toBe(0)
    expect(result.current.newChannels).toBe(0)
  })

  it('starts the counts at zero and ignores malformed rows', async () => {
    const users = [
      { ...baseUser, created_at: daysAgo(1) },
      { ...baseUser, id: 'u2', created_at: 12345 },
    ]
    const channels = [
      { ...baseChannel, created_at: daysAgo(1) },
      { id: 'c2', name: 'Broken' },
    ]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 0, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.users).toHaveLength(1)
    expect(result.current.channels).toHaveLength(1)
    expect(result.current.newUsers).toBe(1)
    expect(result.current.newChannels).toBe(1)
  })

  it('reports zero counts for empty lists', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [], error: null } as any)
    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.newUsers).toBe(0)
    expect(result.current.newChannels).toBe(0)
    expect(result.current.error).toBeNull()
  })

  it('filters malformed abuse-report rows while valid rows survive', async () => {
    const reports = [
      { ...baseReport },
      { ...baseReport, id: 'r2', reported_user_id: null, channel_name: null },
      { id: 'r3', reason: 42 },
    ]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reports, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.reports).toHaveLength(2)
    expect(result.current.reports[1].id).toBe('r2')
    expect(result.current.reports[1].reported_user_id).toBeNull()
  })

  it('resolveReport calls the RPC and updates the report in place', async () => {
    const reports = [{ ...baseReport }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reports, error: null })
      if (fn === 'admin_resolve_abuse_report') return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.reports).toHaveLength(1))

    await act(async () => {
      await expect(result.current.resolveReport('r1', 'resolved')).resolves.toBeNull()
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_resolve_abuse_report', {
      p_report_id: 'r1',
      p_status: 'resolved',
    })
    expect(result.current.reports[0].status).toBe('resolved')
  })

  it('resolveReport surfaces the RPC error without mutating the report', async () => {
    const reports = [{ ...baseReport }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reports, error: null })
      if (fn === 'admin_resolve_abuse_report') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.reports).toHaveLength(1))

    await act(async () => {
      const err = await result.current.resolveReport('r1', 'dismissed')
      expect(err).toBeInstanceOf(Error)
    })
    expect(result.current.reports[0].status).toBe('pending')
  })

  it('resolveReport catches a rejected RPC and returns the error', async () => {
    const reports = [{ ...baseReport }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: reports, error: null })
      if (fn === 'admin_resolve_abuse_report') return Promise.reject(new Error('boom'))
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.reports).toHaveLength(1))

    await act(async () => {
      const err = await result.current.resolveReport('r1', 'resolved')
      expect(err).toBeInstanceOf(Error)
      expect((err as Error).message).toBe('boom')
    })
    expect(result.current.reports[0].status).toBe('pending')
  })

  it('accepts null values in nullable user and channel fields', async () => {
    const users = [{ ...baseUser, display_name: null, email: null, last_login_at: null, last_message_at: null, avatar_url: null, provider: null, channels: [] }]
    const channels = [{ ...baseChannel, gm_id: null, last_message_at: null, gm_display_name: null }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_list_abuse_reports') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: 0, error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.users).toEqual(users)
    expect(result.current.channels).toEqual(channels)
    expect(result.current.error).toBeNull()
  })

  it('parses channel memberships with their flags', async () => {
    const users = [{
      ...baseUser,
      channels: [
        { name: 'Strahd', character_name: 'Aragorn', joined_at: '2026-01-01', is_blocked: false, is_active_player: true },
        { name: 'Loot', character_name: '', joined_at: '2026-02-01', is_blocked: true, is_active_player: false },
      ],
    }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.users).toEqual(users)
  })

  it('suspendUser catches a rejected RPC and returns the error', async () => {
    const users = [{ ...baseUser }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_suspend_user') return Promise.reject(new Error('boom'))
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.users).toHaveLength(1))

    await act(async () => {
      const err = await result.current.suspendUser('u1', true, 'Spamming')
      expect(err).toBeInstanceOf(Error)
      expect((err as Error).message).toBe('boom')
    })
    expect(result.current.users[0].is_suspended).toBe(false)
  })

  it('claimChannel catches a rejected RPC and returns the error', async () => {
    const channels = [{ ...baseChannel, gm_id: null }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_claim_channel') return Promise.reject(new Error('boom'))
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      const err = await result.current.claimChannel('c2')
      expect(err).toBeInstanceOf(Error)
      expect((err as Error).message).toBe('boom')
    })
    expect(result.current.channels[0].gm_id).toBeNull()
  })

  it('suspendUser calls the RPC and flips the user in place', async () => {
    const users = [{ ...baseUser }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_suspend_user') return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.users).toHaveLength(1))

    await act(async () => {
      await expect(result.current.suspendUser('u1', true, 'Spamming')).resolves.toBeNull()
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_suspend_user', {
      p_user_id: 'u1',
      p_suspend: true,
      p_reason: 'Spamming',
    })
    expect(result.current.users[0].is_suspended).toBe(true)
  })

  it('suspendUser surfaces the RPC error without mutating the list', async () => {
    const users = [{ ...baseUser }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_users') return Promise.resolve({ data: users, error: null })
      if (fn === 'admin_suspend_user') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.users).toHaveLength(1))

    await act(async () => {
      const err = await result.current.suspendUser('u1', true, 'Spamming')
      expect(err).toBeInstanceOf(Error)
    })
    expect(result.current.users[0].is_suspended).toBe(false)
  })

  it('claimChannel calls the RPC and stamps the admin as GM', async () => {
    const channels = [{ ...baseChannel, gm_id: null }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_claim_channel') return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      await expect(result.current.claimChannel('c1')).resolves.toBeNull()
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_claim_channel', { p_channel_id: 'c1' })
    expect(result.current.channels[0].gm_id).toBe('admin1')
    expect(result.current.channels[0].gm_display_name).toBe('Admin')
  })

  it('takedownChannel calls the RPC with the reason and marks the row', async () => {
    const channels = [{ ...baseChannel, join_mode: 'approval', pending_request_count: 2 }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_takedown_channel') return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      await expect(result.current.takedownChannel('c1', 'spam')).resolves.toBeNull()
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_takedown_channel', {
      p_channel_id: 'c1',
      p_reason: 'spam',
    })
    // The row reflects the takedown without a refetch: unlisted AND marked, so
    // the console can tell it apart from an ordinary private channel.
    expect(result.current.channels[0].join_mode).toBe('invite')
    expect(result.current.channels[0].listing_takedown_at).not.toBeNull()
    // The server closes the open applications with the takedown, so the row must
    // not keep showing a count that no longer exists.
    expect(result.current.channels[0].pending_request_count).toBe(0)
  })

  it('restoreChannelListing clears the marker', async () => {
    const channels = [{ ...baseChannel, listing_takedown_at: '2026-10-16T10:00:00Z' }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_restore_channel_listing') return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      await expect(result.current.restoreChannelListing('c1')).resolves.toBeNull()
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_restore_channel_listing', {
      p_channel_id: 'c1',
    })
    expect(result.current.channels[0].listing_takedown_at).toBeNull()
  })

  it('takedownChannel surfaces the RPC error and leaves the row alone', async () => {
    const channels = [{ ...baseChannel, join_mode: 'approval' }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_takedown_channel') return Promise.resolve({ data: null, error: { message: 'Not authorized' } })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      await expect(result.current.takedownChannel('c1', 'spam')).resolves.toEqual({ message: 'Not authorized' })
    })
    expect(result.current.channels[0].join_mode).toBe('approval')
    expect(result.current.channels[0].listing_takedown_at).toBeNull()
  })

  it('claimChannel surfaces the RPC error', async () => {
    const channels = [{ ...baseChannel, gm_id: null }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_channels') return Promise.resolve({ data: channels, error: null })
      if (fn === 'admin_claim_channel') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.channels).toHaveLength(1))

    await act(async () => {
      const err = await result.current.claimChannel('c2')
      expect(err).toBeInstanceOf(Error)
    })
    expect(result.current.channels[0].gm_id).toBeNull()
  })

  it('upsertSettings writes app_settings rows with the key conflict target', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as any)
    const upsert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(supabase.from).mockReturnValue({ upsert } as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await expect(result.current.upsertSettings([{ key: 'max_channels_per_user', value: 15 }])).resolves.toBeNull()
    })
    expect(supabase.from).toHaveBeenCalledWith('app_settings')
    expect(upsert).toHaveBeenCalledWith([{ key: 'max_channels_per_user', value: 15 }], { onConflict: 'key' })
  })

  it('upsertSettings surfaces the error', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as any)
    const err = new Error('nope')
    const upsert = vi.fn().mockResolvedValue({ error: err })
    vi.mocked(supabase.from).mockReturnValue({ upsert } as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await expect(result.current.upsertSettings([{ key: 'max_channels_per_user', value: 15 }])).resolves.toBe(err)
    })
  })

  it('getUserHistory returns validated audit entries', async () => {
    const history = [{ id: 'h1', action: 'suspend_user', reason: 'Spam', admin_name: 'Admin', created_at: '2026-01-01' }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_get_user_history') return Promise.resolve({ data: history, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      const entries = await result.current.getUserHistory('u1')
      expect(entries).toEqual(history)
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_get_user_history', { p_user_id: 'u1' })
  })

  it('getUserHistory filters malformed entries and drops non-array payloads', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_get_user_history') return Promise.resolve({ data: [{ id: 'h1', action: 'suspend_user', reason: 'Spam', admin_name: 'Admin', created_at: '2026-01-01' }, { bad: true }], error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      const entries = await result.current.getUserHistory('u1')
      expect(Array.isArray(entries)).toBe(true)
      expect((entries as any[]).length).toBe(1)
      expect((entries as any[])[0].id).toBe('h1')
    })
  })

  it('getUserHistory returns an error message when the RPC errors', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_get_user_history') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      const entries = await result.current.getUserHistory('u1')
      expect(typeof entries).toBe('string')
    })
  })

  it('getUserHistory returns an error message for a non-array payload', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_get_user_history') return Promise.resolve({ data: { not: 'array' }, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      const entries = await result.current.getUserHistory('u1')
      expect(entries).toBe('Failed to load audit history.')
    })
  })

  it('readMessage returns the parsed message for investigation', async () => {
    const message = {
      id: 'm1', channel_id: 'c1', channel_name: 'Curse of Strahd', sender_id: 'u2',
      sender_display_name: 'Bob', type: 'regular', content: 'the reported words',
      is_deleted: false, created_at: '2026-03-02T00:00:00Z',
    }
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_read_message') return Promise.resolve({ data: [message], error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await act(async () => {
      await expect(result.current.readMessage('m1')).resolves.toMatchObject({ content: 'the reported words' })
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_read_message', { p_message_id: 'm1' })
  })

  it('readMessage returns null when the message no longer exists', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_read_message') return Promise.resolve({ data: [], error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await act(async () => {
      await expect(result.current.readMessage('gone')).resolves.toBeNull()
    })
  })

  it('readMessage surfaces the RPC error as a string', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_read_message') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await act(async () => {
      await expect(result.current.readMessage('m1')).resolves.toBe('nope')
    })
  })

  it('listUserMessages returns parsed rows and passes the page cursor', async () => {
    const rows = [{
      id: 'm1', channel_id: 'c1', channel_name: 'Curse of Strahd', content: 'hi',
      type: 'regular', is_deleted: false, created_at: '2026-03-02T00:00:00Z',
    }]
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_user_messages') return Promise.resolve({ data: rows, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await act(async () => {
      const messages = await result.current.listUserMessages('u1', {
        before: '2026-02-01T00:00:00Z',
        beforeId: 'm9',
        limit: 10,
      })
      expect(messages).toHaveLength(1)
    })
    expect(supabase.rpc).toHaveBeenCalledWith('admin_list_user_messages', {
      p_user_id: 'u1', p_before: '2026-02-01T00:00:00Z', p_before_id: 'm9', p_limit: 10,
    })
  })

  it('listUserMessages drops malformed rows and surfaces RPC errors', async () => {
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_user_messages') return Promise.resolve({ data: { not: 'array' }, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    const { result } = renderHook(() => useAdminData(true))
    await act(async () => {
      const messages = await result.current.listUserMessages('u1')
      expect(messages).toBe('Failed to load message history.')
    })

    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'admin_list_user_messages') return Promise.resolve({ data: null, error: new Error('nope') })
      return Promise.resolve({ data: [], error: null })
    }) as any)
    await act(async () => {
      await expect(result.current.listUserMessages('u2')).resolves.toBe('nope')
    })
  })
})
