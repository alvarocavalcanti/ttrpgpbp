import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { DirectoryPage } from './DirectoryPage'
import { supabase } from '../../lib/supabase'

// Integration-level pagination coverage (#856): the hook's own tests call
// loadMore() directly, which cannot show that the visitor's button is usable —
// DirectoryPage disables it from `loadingMore`. This file renders the page with
// the REAL hook so the generation reset and the button are exercised together.

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: vi.fn() },
}))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../../hooks/usePlatformStats', () => ({
  usePlatformStats: () => ({ stats: null, loading: false }),
}))
vi.mock('../../lib/analytics', () => ({ trackEvent: vi.fn() }))

function rows(prefix: string) {
  return Array.from({ length: 20 }, (_, i) => ({
    name: `${prefix} ${i}`,
    description: 'A weekly game.',
    game_system: 'shadowdark',
  }))
}

function renderPage() {
  return render(
    <MemoryRouter>
      <DirectoryPage />
    </MemoryRouter>,
  )
}

describe('DirectoryPage pagination under a search change', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('leaves Load more usable for the new search while the old page is pending', async () => {
    let resolveStale!: (value: { data: unknown; error: null }) => void
    const stalePage = new Promise<{ data: unknown; error: null }>((resolve) => {
      resolveStale = resolve
    })
    vi.mocked(supabase.rpc)
      .mockResolvedValueOnce({ data: rows('Old'), error: null } as any) // first load
      .mockReturnValueOnce(stalePage as any) // Load more for the first search, pending
      .mockResolvedValueOnce({ data: rows('New'), error: null } as any) // new search, page 1

    renderPage()

    const loadMore = await screen.findByRole('button', { name: 'Load more' })
    expect(loadMore).toBeEnabled()

    fireEvent.click(loadMore)

    // A search change while that page is still in flight: the new generation's
    // first page lands, so its own Load more must be usable immediately.
    fireEvent.change(screen.getByLabelText('Search games'), { target: { value: 'new' } })

    await waitFor(() => expect(screen.getByText('New 0')).toBeInTheDocument())
    const newLoadMore = screen.getByRole('button', { name: 'Load more' })
    expect(newLoadMore).toBeEnabled()

    // …and the obsolete page settling later neither appends rows nor touches it.
    await act(async () => {
      resolveStale({ data: rows('Old'), error: null })
    })
    expect(screen.queryByText('Old 0')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled()
  })
})
