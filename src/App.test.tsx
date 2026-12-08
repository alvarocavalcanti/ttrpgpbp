import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import App, { isUnrenderedOwnWrite } from './App'
import { supabase } from './lib/supabase'
import { trackEvent } from './lib/analytics'
import { setTextSize } from './hooks/useTextSize'
import { clearRealtimeStatus } from './lib/realtime'

vi.mock('./lib/analytics', () => ({
  trackEvent: vi.fn(),
  trackPageView: vi.fn(),
}))

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn().mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    }),
    removeChannel: vi.fn(),
  },
}))

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Keep the changelog modal from auto-opening during App-level tests; the
    // dedicated "Change Log" menu item test covers it explicitly.
    localStorage.setItem('changelog:forever', 'true')
    // useChannels fetches unread counts via a single RPC; admin gating uses the
    // is_server_admin RPC. Non-admin by default unless a test overrides it.
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)
  })

  it('renders the landing marketing page at / when unauthenticated', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Play your tabletop RPG, one post at a time' })).toBeInTheDocument()
    expect(screen.queryByText('Sign in with Google or an email link to securely create and access your roleplaying campaigns.')).not.toBeInTheDocument()
  })

  it('renders the login page at /login when unauthenticated', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    window.history.pushState({}, '', '/login')
    render(<App />)

    // Wait for the AuthProvider to resolve loading state
    expect(await screen.findByText('Sign in with Google or an email link to securely create and access your roleplaying campaigns.')).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('serves the public marketing page to anonymous visitors', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    window.history.pushState({}, '', '/features')
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Play your tabletop RPG, one post at a time' })).toBeInTheDocument()
    expect(screen.queryByText('Sign in with Google or an email link to securely create and access your roleplaying campaigns.')).not.toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('serves the marketing page with a trailing slash', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    window.history.pushState({}, '', '/features/')
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Play your tabletop RPG, one post at a time' })).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('hides the changelog popup on the marketing page for signed-in visitors (#536)', async () => {
    // beforeEach suppresses the modal via changelog:forever; drop the
    // sentinels so the auto-open would fire if the route were not gated.
    localStorage.removeItem('changelog:forever')
    localStorage.removeItem('changelog:seen')

    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    window.history.pushState({}, '', '/features')
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Play your tabletop RPG, one post at a time' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: "What's new" })).not.toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('renders lobby and lists Account in the menu drawer when authenticated', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: 'http://example.com/avatar.png', terms_version: '2026-09-29' },
      error: null,
    })
    // Profile fetch: select().eq().single()
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    // Lobby/channel queries resolve to empty lists (profiles is handled above).
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)
    
    expect(await screen.findByRole('link', { name: 'Role by Post' })).toBeInTheDocument()
    // A channel-less user lands on Discover, so the lobby proves itself by its
    // tabs rather than the My Games empty state (which stays on My Games).
    expect(await screen.findByRole('tab', { name: 'Discover' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My Games' })).toBeInTheDocument()
    // #642: the trailing menu icon cancels its own p-2 so its glyph lines up
    // with the leading logo instead of sitting 8px further in.
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveClass('-mr-2')
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument()
  })

  it('pins the shell to the viewport on /messages so the inbox scrolls internally', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/messages')
    render(<App />)
    window.history.replaceState({}, '', '/')

    // DAMP literals: the Messages route must pin the shell to the viewport and
    // let <main> shrink (min-h-0), so the screen — not the document — scrolls.
    const host = await screen.findByTestId('app-banner-host')
    const shell = host.parentElement!
    expect(shell).toHaveClass('h-[100dvh]')
    expect(shell).toHaveClass('overflow-hidden')
    expect(host.nextElementSibling).toHaveClass('min-h-0')
  })

  // The admin routes pin the shell to the viewport so their screens scroll
  // internally (see AppShell). One boot harness for both URLs; each test keeps
  // its own DAMP literal assertions.
  const mountAdminAt = async (path: string) => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Admin', avatar_url: null, server_admin: true, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    window.history.pushState({}, '', path)
    render(<App />)
    window.history.replaceState({}, '', '/')

    const host = await screen.findByTestId('app-banner-host')
    return { shell: host.parentElement!, host }
  }

  it('pins the shell to the viewport on the admin console so it scrolls internally', async () => {
    // DAMP literals: the admin console must pin the shell to the viewport and
    // let <main> shrink (min-h-0), so the console — not the document — scrolls
    // and the app nav stays put.
    const { shell, host } = await mountAdminAt('/admin')
    expect(shell).toHaveClass('h-[100dvh]')
    expect(shell).toHaveClass('overflow-hidden')
    expect(host.nextElementSibling).toHaveClass('min-h-0')
  })

  it('pins the shell to the viewport on the admin channel screen', async () => {
    // The admin channel route is a param template, so the shell predicate
    // matches it (not an equality) — this guards that branch.
    const { shell, host } = await mountAdminAt('/admin/channels/c1')
    expect(shell).toHaveClass('h-[100dvh]')
    expect(shell).toHaveClass('overflow-hidden')
    expect(host.nextElementSibling).toHaveClass('min-h-0')
  })

  it('pins the shell to the viewport on the public help pages', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any)
    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    // `/help` is an exact path and `/help/:topic` a param template, so both
    // branches of the shell predicate are guarded here. DAMP literals: the
    // shell must pin to the viewport and <main> must shrink (min-h-0).
    for (const path of ['/help', '/help/dice-rolling']) {
      window.history.pushState({}, '', path)
      const { unmount } = render(<App />)
      const host = await screen.findByTestId('app-banner-host')
      const shell = host.parentElement!
      expect(shell).toHaveClass('h-[100dvh]')
      expect(shell).toHaveClass('overflow-hidden')
      expect(host.nextElementSibling).toHaveClass('min-h-0')
      unmount()
    }
    window.history.replaceState({}, '', '/')
  })

  it('keeps a deep-link query string (invite ?code=) when AppNav mounts', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/join/123?code=abc123')
    render(<App />)

    expect(await screen.findByText('Join Channel')).toBeInTheDocument()
    // The invite code must survive AppNav's lobby-search param sync.
    expect(window.location.search).toBe('?code=abc123')
    window.history.replaceState({}, '', '/')
  })

  it('syncs lobby search into ?q= without dropping other lobby params', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/?foo=bar')
    render(<App />)

    // Type only once the lobby (and its URL-sync effect) has mounted; the
    // header search exists during the auth/profile load too.
    await screen.findByRole('tab', { name: 'My Games' })
    const input = await screen.findByLabelText('Search channels')
    fireEvent.change(input, { target: { value: 'dragon' } })

    await waitFor(() => {
      expect(window.location.search).toContain('q=dragon')
      expect(window.location.search).toContain('foo=bar')
    }, { timeout: 2000 })

    fireEvent.change(input, { target: { value: '' } })

    await waitFor(() => {
      expect(window.location.search).not.toContain('q=')
      expect(window.location.search).toContain('foo=bar')
      // The clear must survive the earlier write committing after it: the box
      // is never repopulated with the abandoned query (main CI flake, #843).
      expect(input).toHaveValue('')
    }, { timeout: 2000 })

    window.history.replaceState({}, '', '/')
  })

  it('adopts an external ?q change and drops the pending write', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/?foo=bar')
    render(<App />)

    const input = await screen.findByLabelText('Search channels')
    // Still inside the 300ms debounce when the navigation lands below.
    fireEvent.change(input, { target: { value: 'drag' } })

    // A back/forward navigation that changes ?q behind the box's back. pushState
    // alone does not notify the router; popstate is the event it listens to.
    act(() => {
      window.history.pushState({}, '', '/?foo=bar&q=beam')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    // The box adopts the navigation...
    await waitFor(() => expect(input).toHaveValue('beam'))

    // ...and the abandoned text does not overwrite ?q in the meantime: the
    // effect that ran for this navigation must not write the lagging 'drag'.
    expect(new URLSearchParams(window.location.search).get('q')).toBe('beam')

    // Nor after its debounce elapses.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    const params = new URLSearchParams(window.location.search)
    expect(params.get('q')).toBe('beam')
    expect(params.get('foo')).toBe('bar')
    expect(input).toHaveValue('beam')

    window.history.replaceState({}, '', '/')
  })

  it('adopts an external ?q change after the input has settled', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/?q=dragon')
    render(<App />)

    const input = await screen.findByLabelText('Search channels')
    expect(input).toHaveValue('dragon')

    // Let the mount-time write settle, so `debouncedSearch === searchInput`.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(new URLSearchParams(window.location.search).get('q')).toBe('dragon')

    act(() => {
      window.history.pushState({}, '', '/?q=beam')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    await waitFor(() => expect(input).toHaveValue('beam'))
    expect(new URLSearchParams(window.location.search).get('q')).toBe('beam')

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(new URLSearchParams(window.location.search).get('q')).toBe('beam')
    expect(input).toHaveValue('beam')

    window.history.replaceState({}, '', '/')
  })

  it('hides the lobby search on the Discover tab, which carries its own box', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/?tab=discover')
    render(<App />)

    // Discover brings its own search box, so the header one is hidden there
    // rather than left on screen with nothing to act on.
    expect(await screen.findByLabelText('Search games')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search channels')).not.toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('shows Server Admin menu item only for server admins', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Admin', avatar_url: null, server_admin: true, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { name: 'Server Admin' })).toBeInTheDocument()
  })

  it('hides Server Admin menu item for non-admin users', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Regular', avatar_url: null, server_admin: false, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.queryByText('Server Admin')).not.toBeInTheDocument()
  })

  it('shows the Help menu item and navigates to the help page', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByText('Help'))
    expect(await screen.findByText('Help Topics')).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('offers a Report a Bug entry that opens the prefilled support composer', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { name: 'Report a Bug' })).toHaveAttribute(
      'href',
      '/messages?compose=bug',
    )
    window.history.replaceState({}, '', '/')
  })

  it('shows the About menu item and navigates to the About page', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByRole('link', { name: 'About' }))
    expect(await screen.findByRole('heading', { name: 'About Role by Post' })).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('navigates to the admin page from the menu for server admins', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Admin', avatar_url: null, server_admin: true, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: true, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByRole('link', { name: 'Server Admin' }))
    expect(await screen.findByText('Users')).toBeInTheDocument()
    expect(screen.getByText('Server Admin')).toBeInTheDocument()
  })

  it('opens the changelog modal from the Change Log menu item', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByText('Change Log'))
    expect(await screen.findByRole('dialog', { name: "What's new" })).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('replaces the entry when the header logo returns to the lobby so back does not re-enter a sub-page', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByText('Help'))
    await screen.findByText('Help Topics')

    fireEvent.click(screen.getByRole('link', { name: 'Role by Post' }))
    expect(await screen.findByRole('tab', { name: 'Discover' })).toBeInTheDocument()

    window.history.back()
    await waitFor(() => {
      expect(window.location.pathname).toBe('/')
    })
    expect(screen.queryByText('Help Topics')).not.toBeInTheDocument()
  })
})

describe('App main menu drawer', () => {
  const swipe = (type: 'touchstart' | 'touchend', x: number, y = 200) => {
    const event = new Event(type, { bubbles: true }) as unknown as TouchEvent
    Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: y }] })
    act(() => {
      window.dispatchEvent(event)
    })
  }

  const renderLobby = async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }

    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)
    await screen.findByRole('link', { name: 'Role by Post' })
    // The brand link is in the always-rendered header, so it also exists while
    // the auth/profile load still paints the marketing landing at `/`. Wait for
    // the lobby itself on the home route, or an assertion races that transient
    // landing (issue #825 exposes the load state a beat longer).
    if (window.location.pathname === '/') {
      await screen.findByRole('tab', { name: 'My Games' })
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('changelog:forever', 'true')
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  })

  it('opens the drawer from a right-edge swipe and closes on backdrop tap', async () => {
    await renderLobby()

    swipe('touchstart', 380)
    swipe('touchend', 260)
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('menu-backdrop'))
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
  })

  it('closes the drawer on Escape', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
  })

  it('closes the drawer via the dedicated close button (issue #511)', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument()
    expect(screen.getByTestId('menu-close')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('menu-close'))
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
  })

  it('tracks how the main menu is opened and closed (issue #511)', async () => {
    await renderLobby()

    // Open via hamburger toggle...
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(trackEvent).toHaveBeenCalledWith('menu_open', { menu: 'main', method: 'toggle' })

    // ...close via the dedicated close button...
    fireEvent.click(screen.getByTestId('menu-close'))
    expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'main', method: 'button' })

    // ...reopen via right-edge swipe, close via backdrop tap.
    swipe('touchstart', 380)
    swipe('touchend', 260)
    expect(trackEvent).toHaveBeenCalledWith('menu_open', { menu: 'main', method: 'swipe' })

    fireEvent.click(screen.getByTestId('menu-backdrop'))
    expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'main', method: 'backdrop' })

    // Escape close without a stray event when nothing is open.
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(trackEvent).not.toHaveBeenCalledWith('menu_close', { menu: 'main', method: 'escape' })

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(trackEvent).toHaveBeenCalledWith('menu_close', { menu: 'main', method: 'escape' })
  })

  it('hides the backdrop from the a11y tree and traps focus in the drawer (UX-4)', async () => {
    await renderLobby()

    const trigger = screen.getByRole('button', { name: 'Menu' })
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument()

    // Backdrop stays a convenience click target: hidden from the a11y tree,
    // not a focusable role="button".
    const backdrop = screen.getByTestId('menu-backdrop')
    expect(backdrop).toHaveAttribute('aria-hidden', 'true')
    expect(backdrop).not.toHaveAttribute('role')

    // The trap moves focus into the drawer on open (the new close X is the
    // first focusable), Tab wraps from the last item back to the first, and
    // closing hands focus back to the trigger.
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()
    screen.getByRole('button', { name: 'Sign Out' }).focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(trigger).toHaveFocus()
  })

  it('folds search and dark mode into the drawer', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByLabelText('Search channels in menu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dark mode' })).toBeInTheDocument()
    // Account and Notifications are the two top-level settings destinations.
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/settings')
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'href',
      '/notifications',
    )
    expect(screen.getByRole('link', { name: 'AI Disclaimer' })).toHaveAttribute(
      'href',
      '/ai-disclaimer',
    )
  })

  it('serves the notifications page at /notifications', async () => {
    window.history.pushState({}, '', '/notifications')
    await renderLobby()

    expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('groups the drawer rows under labelled sections', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))

    const sections = [...screen.getByRole('navigation', { name: 'Main menu' }).querySelectorAll('p')].map(
      (label) => label.textContent,
    )
    // Order matters: settings first, then inbox, reference, legal, operator.
    expect(sections).toEqual(['You', 'Messages', 'Browse', 'Legal'])

    // Report a Bug is a Messages deep link, so it sits in that group.
    const messagesGroup = screen.getByRole('link', { name: 'Report a Bug' }).parentElement
    expect(messagesGroup).toContainElement(screen.getByRole('link', { name: 'Messages' }))
  })

  it('opens the Text size sheet from the menu and applies the size', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Text size' }))

    // The drawer hands over to the sheet instead of stacking the two.
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Text size' })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('slider', { name: 'Text size' }), { target: { value: '125' } })

    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.25')
    expect(localStorage.getItem('rolebypost-text-size')).toBe('125')
    act(() => setTextSize(100))
  })

  it('keeps the chosen size after the sheet closes', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Text size' }))
    const dialog = screen.getByRole('dialog', { name: 'Text size' })
    fireEvent.change(screen.getByRole('slider', { name: 'Text size' }), { target: { value: '75' } })

    fireEvent.click(dialog.firstElementChild as Element)

    expect(screen.queryByRole('dialog', { name: 'Text size' })).not.toBeInTheDocument()
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('0.75')
    act(() => setTextSize(100))
  })

  it('ignores the edge-swipe gesture while the Text size sheet is open', async () => {
    await renderLobby()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Text size' }))

    // A slider drag that starts near the right edge must not open the drawer
    // behind the sheet.
    swipe('touchstart', 380)
    swipe('touchend', 260)

    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Text size' })).toBeInTheDocument()
  })

  it('does not open on swipes that start mid-screen', async () => {
    await renderLobby()

    swipe('touchstart', 100)
    swipe('touchend', -20)
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
  })
})

describe('App messages menu item', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('changelog:forever', 'true')
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)
  })

  it('shows the Messages menu item for regular non-admin users', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)
    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Regular User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    render(<App />)

    await screen.findByRole('link', { name: 'Role by Post' })
    // Wait for the lobby itself: the brand link also exists while the
    // auth/profile load is still painting the marketing landing at `/`.
    await screen.findByRole('tab', { name: 'My Games' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { name: 'Messages' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Server Admin' })).not.toBeInTheDocument()
  })
})

describe('AppNav connection chip (#882)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('changelog:forever', 'true')
    vi.mocked(supabase.rpc).mockImplementation(((fn: string) => {
      if (fn === 'is_server_admin') return Promise.resolve({ data: false, error: null })
      return Promise.resolve({ data: [], error: null })
    }) as any)
  })

  afterEach(() => {
    act(() => window.dispatchEvent(new Event('online')))
    clearRealtimeStatus('banner-host-test')
  })

  it('renders the offline chip in the app header, not the floating banner host', async () => {
    // Issue #882: connection state is a persistent condition, so it lives in
    // the header, not as a floating card above modals. Asserted literally so a
    // return to the host fails.
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: { id: '123' } } },
      error: null,
    } as any)

    vi.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    } as any)

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: '123', display_name: 'Test User', avatar_url: null, terms_version: '2026-09-29' },
      error: null,
    })
    const profileChain = { select: () => ({ eq: () => ({ single: mockSingle }) }) }
    const empty = { data: [], error: null }
    const listChain = {
      select: () => listChain,
      eq: () => listChain,
      order: () => Promise.resolve(empty),
      gt: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      // eslint-disable-next-line unicorn/no-thenable
      then: (cb: any) => Promise.resolve(empty).then(cb),
    }
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'profiles') return profileChain as any
      return listChain as any
    })

    window.history.pushState({}, '', '/')
    render(<App />)
    await screen.findByRole('tab', { name: 'My Games' })

    act(() => window.dispatchEvent(new Event('offline')))

    const chip = await screen.findByTestId('connection-chip')
    expect(chip).toHaveAttribute('data-state', 'offline')
    expect(chip.closest('header')).not.toBeNull()
    expect(chip.closest('[data-testid="app-banner-host"]')).toBeNull()
    expect(screen.queryByTestId('realtime-banner')).not.toBeInTheDocument()
  })
})

describe('lobby ?q write lag', () => {
  // The router commits a write asynchronously, so the URL can briefly report
  // the value our write replaced. That lag must be ignored — but only that.
  it('ignores a write that has not rendered yet: same entry, replaced value', () => {
    expect(isUnrenderedOwnWrite('', { value: 'dragon', from: '', key: 'k1' }, 'k1')).toBe(true)
  })

  it('adopts a Back to a different entry holding that same value', () => {
    // The case an unrendered write can be skipped for: Back lands on another
    // entry whose ?q equals the value the write replaced. Its key differs, so
    // it is the player navigating and must be adopted.
    expect(isUnrenderedOwnWrite('', { value: 'dragon', from: '', key: 'k1' }, 'k2')).toBe(false)
  })

  it('adopts a value the pending write did not replace', () => {
    expect(isUnrenderedOwnWrite('orc', { value: 'dragon', from: '', key: 'k1' }, 'k1')).toBe(false)
  })

  it('adopts when no write is pending', () => {
    expect(isUnrenderedOwnWrite('', null, 'k1')).toBe(false)
  })
})
