import { renderHook, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mediaRoomIdsFor, useChannelMedia } from './useChannelMedia'
import { supabase } from '../lib/supabase'

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: { from: vi.fn() },
  },
}))

const mockFrom = vi.mocked(supabase.storage.from)

describe('mediaRoomIdsFor', () => {
  const rooms = [
    { id: 'r-all', visibility: 'all' },
    { id: 'r-gm', visibility: 'gm' },
    { id: 'r-private', visibility: 'private' },
  ]

  it('keeps every everyone-room and adds the room being viewed', () => {
    expect(mediaRoomIdsFor(rooms, 'r-private')).toEqual(['r-all', 'r-private'])
    expect(mediaRoomIdsFor(rooms, 'r-gm')).toEqual(['r-all', 'r-gm'])
  })

  it('never lists another restricted room', () => {
    expect(mediaRoomIdsFor(rooms, null)).toEqual(['r-all'])
  })

  it('does not duplicate the current room when it is already visible to everyone', () => {
    expect(mediaRoomIdsFor(rooms, 'r-all')).toEqual(['r-all'])
  })
})

describe('useChannelMedia', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFrom.mockReturnValue({
      list: vi.fn().mockResolvedValue({
        data: [
          { name: 'b.jpg', created_at: '2026-01-02T00:00:00.000Z' },
          { name: 'a.jpg', created_at: '2026-01-01T00:00:00.000Z' },
        ],
        error: null,
      }),
    } as any)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists the channel message folder newest first and maps to full paths', async () => {
    const { result } = renderHook(() => useChannelMedia('c1', []))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mockFrom).toHaveBeenCalledWith('images')
    expect(mockFrom.mock.results[0].value.list).toHaveBeenCalledWith('c1/message', {
      limit: 100,
      offset: 0,
      sortBy: { column: 'created_at', order: 'desc' },
    })
    expect(result.current.items).toEqual([
      { path: 'c1/message/b.jpg', name: 'b.jpg' },
      { path: 'c1/message/a.jpg', name: 'a.jpg' },
    ])
    expect(result.current.error).toBeNull()
  })

  it('merges room folders with Main, newest first', async () => {
    const list = vi.fn().mockImplementation((prefix: string) => {
      if (prefix === 'c1/message') {
        return Promise.resolve({ data: [{ name: 'main.jpg', created_at: '2026-01-01T00:00:00.000Z' }], error: null })
      }
      if (prefix === 'c1/rooms/r1/message') {
        return Promise.resolve({ data: [{ name: 'r1.jpg', created_at: '2026-01-03T00:00:00.000Z' }], error: null })
      }
      return Promise.resolve({ data: [{ name: 'r2.jpg', created_at: '2026-01-02T00:00:00.000Z' }], error: null })
    })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', ['r1', 'r2']))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(list).toHaveBeenCalledWith('c1/message', expect.anything())
    expect(list).toHaveBeenCalledWith('c1/rooms/r1/message', expect.anything())
    expect(list).toHaveBeenCalledWith('c1/rooms/r2/message', expect.anything())
    expect(result.current.items).toEqual([
      { path: 'c1/rooms/r1/message/r1.jpg', name: 'r1.jpg' },
      { path: 'c1/rooms/r2/message/r2.jpg', name: 'r2.jpg' },
      { path: 'c1/message/main.jpg', name: 'main.jpg' },
    ])
    expect(result.current.error).toBeNull()
  })

  it('keeps the room images when one room prefix fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const list = vi.fn().mockImplementation((prefix: string) => {
      if (prefix === 'c1/rooms/r-bad/message') {
        return Promise.resolve({ data: null, error: { message: 'permission denied' } })
      }
      return Promise.resolve({ data: [{ name: 'ok.jpg', created_at: '2026-01-01T00:00:00.000Z' }], error: null })
    })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', ['r-bad', 'r-good']))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBeNull()
    expect(result.current.partialError).toBe('permission denied')
    expect(result.current.items).toHaveLength(2)
    expect(result.current.items.map(i => i.path)).toContain('c1/rooms/r-good/message/ok.jpg')
    expect(consoleError).toHaveBeenCalled()
  })

  it('reports a partial error even when nothing loaded, and clears it on retry', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const list = vi
      .fn()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [{ name: 'ok.jpg', created_at: '2026-01-01T00:00:00.000Z' }], error: null })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', ['r1']))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.items).toEqual([])
    expect(result.current.error).toBeNull()
    expect(result.current.partialError).toBe('permission denied')
    expect(consoleError).toHaveBeenCalled()

    result.current.refetch()
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    expect(result.current.partialError).toBeNull()
    expect(result.current.items).toEqual([{ path: 'c1/rooms/r1/message/ok.jpg', name: 'ok.jpg' }])
  })

  it('surfaces list errors without items', async () => {
    mockFrom.mockReturnValue({
      list: vi.fn().mockResolvedValue({ data: null, error: { message: 'permission denied' } }),
    } as any)

    const { result } = renderHook(() => useChannelMedia('c1', []))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.items).toEqual([])
    expect(result.current.error).toBe('permission denied')
  })

  it('skips the list call without a channel id', async () => {
    const { result } = renderHook(() => useChannelMedia(undefined, ['r1']))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.items).toEqual([])
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('refetches on demand', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ name: 'a.jpg' }], error: null })
      .mockResolvedValueOnce({ data: [{ name: 'b.jpg' }], error: null })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', []))
    await waitFor(() => expect(result.current.items).toEqual([{ path: 'c1/message/a.jpg', name: 'a.jpg' }]))

    result.current.refetch()
    await waitFor(() => expect(result.current.items).toEqual([{ path: 'c1/message/b.jpg', name: 'b.jpg' }]))
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('pages through every result set until a short page', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ name: `p1-${i}.jpg` }))
    const list = vi
      .fn()
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: [{ name: 'last.jpg' }], error: null })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', []))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenNthCalledWith(1, 'c1/message', expect.objectContaining({ offset: 0 }))
    expect(list).toHaveBeenNthCalledWith(2, 'c1/message', expect.objectContaining({ offset: 100 }))
    expect(result.current.items).toHaveLength(101)
    expect(result.current.items[100]).toEqual({ path: 'c1/message/last.jpg', name: 'last.jpg' })
  })

  it('stops paging when a page errors', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ name: `p1-${i}.jpg` }))
    const list = vi
      .fn()
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } })
    mockFrom.mockReturnValue({ list } as any)

    const { result } = renderHook(() => useChannelMedia('c1', []))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(list).toHaveBeenCalledTimes(2)
    expect(result.current.items).toEqual([])
    expect(result.current.error).toBe('permission denied')
  })
})
