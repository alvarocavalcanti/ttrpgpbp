import { renderHook, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useSafetyTools } from './useSafetyTools'
import { supabase } from '../../lib/supabase'

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn()
  }
}))

describe('useSafetyTools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses defaults when no channel id', async () => {
    const { result } = renderHook(() => useSafetyTools(undefined))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.safetyTools).toBeNull()
      // Nothing was read, so callers must not write the empty form back.
      expect(result.current.loaded).toBe(false)
    })
  })

  it('fetches existing safety tools row', async () => {
    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: { channel_id: 'c1', lines: 'no gore', veils: 'romance', updated_at: '2026-01-01' },
      error: null
    })
    const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) } as any)

    const { result } = renderHook(() => useSafetyTools('c1'))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.safetyTools?.lines).toBe('no gore')
      expect(result.current.safetyTools?.veils).toBe('romance')
      expect(result.current.loaded).toBe(true)
    })
  })

  it('leaves safetyTools null when no row exists', async () => {
    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null })
    const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) } as any)

    const { result } = renderHook(() => useSafetyTools('c1'))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.safetyTools).toBeNull()
      // A successful read with no row is still a read the GM can write back.
      expect(result.current.loaded).toBe(true)
    })
  })

  it('resets the settled state when the channel changes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockMaybeSingle = vi.fn()
      .mockResolvedValueOnce({ data: { channel_id: 'c1', lines: 'no gore', veils: 'romance' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) } as any)

    const { result, rerender } = renderHook(({ id }) => useSafetyTools(id), { initialProps: { id: 'c1' } })
    await waitFor(() => expect(result.current.loaded).toBe(true))

    rerender({ id: 'c2' })

    await waitFor(() => expect(result.current.loaded).toBe(false))
    expect(result.current.safetyTools).toBeNull()
  })

  it('logs and returns false on fetch error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } })
    const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) } as any)

    const { result } = renderHook(() => useSafetyTools('c1'))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.safetyTools).toBeNull()
      expect(result.current.loaded).toBe(false)
      expect(result.current.error).toBe('Failed to load safety tools.')
    })
    expect(console.error).toHaveBeenCalled()
  })

  it('recovers a failed read when refetched', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockMaybeSingle = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({ data: { channel_id: 'c1', lines: 'no gore', veils: null }, error: null })
    const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) } as any)

    const { result } = renderHook(() => useSafetyTools('c1'))
    await waitFor(() => expect(result.current.error).toBe('Failed to load safety tools.'))

    act(() => { result.current.refetch() })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
      expect(result.current.safetyTools?.lines).toBe('no gore')
      expect(result.current.loaded).toBe(true)
      expect(result.current.loading).toBe(false)
    })
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2)
  })
})
