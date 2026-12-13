import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export interface ChannelMediaItem {
  /** Full bucket object path, e.g. `{channelId}/message/{uuid}.jpg`. */
  path: string
  /** Bare object name (the uuid filename). */
  name: string
}

export interface ChannelMediaApi {
  items: ChannelMediaItem[]
  loading: boolean
  error: string | null
  /** A room folder failed while Main loaded: show a non-blocking notice. */
  partialError: string | null
  refetch: () => void
}

// Newest-first is the useful order for a media browser. Supabase caps a list
// call at 100 objects, so page with `offset` until a short page ends the set.
// MAX_PAGES is a safety cap (a runaway loop is worse than a truncated grid).
const MESSAGE_FOLDER = 'message'
const ROOM_FOLDER = 'rooms'
const PAGE_SIZE = 100
const MAX_PAGES = 50

interface CollectedItem extends ChannelMediaItem {
  createdAt: string
}

// Rooms whose images are safe to reuse in the target room: every room visible to
// everyone (channel-wide, like Main) plus the room the composer is in. A picture
// from another restricted room is not readable by this room's audience, so it is
// deliberately absent rather than offered and broken.
export function mediaRoomIdsFor(
  rooms: ReadonlyArray<{ id: string; visibility: string }>,
  currentRoomId: string | null | undefined
): string[] {
  const ids = rooms.filter(r => r.visibility === 'all').map(r => r.id)
  if (currentRoomId && !ids.includes(currentRoomId)) ids.push(currentRoomId)
  return ids
}

// Lists the channel's Main `message/` images plus the `message/` images of each
// listed room, newest first. Storage RLS already scopes reads to channel members
// (and, for room paths, to the room's audience), so no client-side filtering is
// needed; the panel decides who may insert.
export function useChannelMedia(channelId: string | undefined, roomIds: string[]): ChannelMediaApi {
  const [items, setItems] = useState<ChannelMediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [partialError, setPartialError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  // Content key, not array identity: callers rebuild the list on every render.
  const roomKey = roomIds.join(',')

  useEffect(() => {
    if (!channelId) {
      setItems([])
      setError(null)
      setPartialError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setPartialError(null)
    const ids = roomKey ? roomKey.split(',') : []
    const prefixes = [
      `${channelId}/${MESSAGE_FOLDER}`,
      ...ids.map(id => `${channelId}/${ROOM_FOLDER}/${id}/${MESSAGE_FOLDER}`),
    ]

    const collect = async (prefix: string): Promise<{ items: CollectedItem[]; error: string | null }> => {
      const collected: CollectedItem[] = []
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error: listError } = await supabase.storage
          .from('images')
          .list(prefix, {
            limit: PAGE_SIZE,
            offset: page * PAGE_SIZE,
            sortBy: { column: 'created_at', order: 'desc' },
          })
        if (cancelled) return { items: [], error: null }
        if (listError) return { items: [], error: listError.message }
        const batch = data ?? []
        for (const o of batch) {
          collected.push({ path: `${prefix}/${o.name}`, name: o.name, createdAt: o.created_at ?? '' })
        }
        if (batch.length < PAGE_SIZE) break
      }
      return { items: collected, error: null }
    }

    const load = async () => {
      const collected: CollectedItem[] = []
      let roomError: string | null = null
      for (let i = 0; i < prefixes.length; i++) {
        const result = await collect(prefixes[i])
        if (cancelled) return
        if (result.error) {
          // Main is the core listing: without it the grid is meaningless. A
          // failed room prefix is dropped so the rest still renders, with a
          // non-blocking notice the panel can offer Retry on.
          if (i === 0) {
            setItems([])
            setError(result.error)
            return
          }
          console.error('Failed to list room media', prefixes[i], result.error)
          roomError = roomError ?? result.error
          continue
        }
        collected.push(...result.items)
      }
      // The per-prefix list is already newest-first; merging them needs the
      // timestamp. Entries without one sort last and keep their relative order.
      collected.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      setPartialError(roomError)
      setItems(collected.map(({ path, name }) => ({ path, name })))
    }

    load().finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [channelId, roomKey, nonce])

  const refetch = useCallback(() => setNonce(n => n + 1), [])

  return { items, loading, error, partialError, refetch }
}
