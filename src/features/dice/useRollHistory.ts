import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { z } from 'zod'
import { subscribeWithRetry } from '../../lib/realtime'

const rollBreakdownSchema = z.object({
  rolls: z.array(z.number()).optional(),
  dropped: z.array(z.number()).optional(),
  modifier: z.number().optional(),
  // Dice-pool rolls (#614) persist their resolved semantics so renderers
  // never re-parse the notation. Absent on pre-pool rows, which read as sum.
  mode: z.enum(['sum', 'pool', 'successes']).optional(),
  target: z.number().optional(),
  successes: z.number().optional()
})
export type RollBreakdown = z.infer<typeof rollBreakdownSchema>

const rollHistorySchema = z.object({
  id: z.string(),
  notation: z.string(),
  result: z.number(),
  breakdown: rollBreakdownSchema,
  created_at: z.string(),
  roller_id: z.string(),
  roller_character_name: z.string().nullable(),
  // Room the roll was made in (#621 Phase 4). Absent on raw realtime rows.
  sub_channel_id: z.string().nullable().optional(),
  sub_channel_name: z.string().nullable().optional()
})

// Realtime INSERTs carry the raw dice_rolls row, which has no
// roller_character_name (that's joined in by get_channel_roll_history).
const rollRealtimeSchema = rollHistorySchema.omit({ roller_character_name: true })

export type DiceRoll = {
  id: string
  notation: string
  result: number
  breakdown: RollBreakdown
  created_at: string
  roller_id: string
  roller_character_name: string | null
  sub_channel_id?: string | null
  sub_channel_name?: string | null
  roller?: { character_name: string | null } | null
}

// Data layer for the roll history (ARCH-1): the history RPC, the realtime
// dice_rolls subscription, and the visibility refetch live here; the modal
// only renders.
export function useRollHistory(channelId: string) {
  const [rolls, setRolls] = useState<DiceRoll[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Bumped by refetch() to re-run the read and the subscription together.
  // Re-running the effect is deliberate: its cleanup already stops realtime,
  // and the alternative (a shared fetch callback) would have to replicate the
  // mounted-guard that keeps a stale channel's rows out of the new one.
  const [refetchKey, setRefetchKey] = useState(0)

  const refetch = useCallback(() => {
    setError(null)
    setLoading(true)
    setRefetchKey(key => key + 1)
  }, [])

  useEffect(() => {
    let mounted = true

    async function fetchRolls() {
      try {
        // get_channel_roll_history runs server-side and excludes rolls whose
        // message has been soft-deleted, so the history can't be polluted by
        // deleted messages.
        const { data, error: rpcError } = await supabase.rpc('get_channel_roll_history', { p_channel_id: channelId })
        if (rpcError) throw rpcError
        const parsed = z.array(rollHistorySchema).safeParse(data)
        if (!parsed.success) {
          if (mounted) setError('Failed to load roll history.')
          return
        }
        const fetched = parsed.data.map(r => ({ ...r, roller: { character_name: r.roller_character_name } }))
        if (!mounted) return
        setRolls(prev => {
          const fetchedIds = new Set(fetched.map(roll => roll.id))
          return [...prev.filter(roll => !fetchedIds.has(roll.id)), ...fetched]
            .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
            .slice(0, 50)
        })
        setError(null)
      } catch (err) {
        console.error('Failed to fetch roll history', err)
        if (mounted) setError('Failed to load roll history.')
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetchRolls()

    let firstSubscribe = true
    const realtimeChannel = supabase
      .channel(`dice_rolls:${channelId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'dice_rolls',
        filter: `channel_id=eq.${channelId}`
      }, async (payload) => {
        const parsed = rollRealtimeSchema.safeParse(payload.new)
        if (!parsed.success) return
        // Fetch the roller's channel-scoped character name (issue #640).
        const { data: member } = await supabase
          .from('channel_members')
          .select('character_name')
          .eq('channel_id', channelId)
          .eq('user_id', parsed.data.roller_id)
          .single()

        // The roller may have left between the roll and this lookup; fall
        // back to the account display name, mirroring the RPC's COALESCE.
        let characterName = member?.character_name ?? null
        if (characterName === null) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('display_name')
            .eq('id', parsed.data.roller_id)
            .single()
          characterName = profile?.display_name ?? null
        }

        // Room the roll landed in (#621 Phase 4), for the history badge.
        let roomId: string | null = null
        let roomName: string | null = null
        const rawMessageId = (payload.new as { message_id?: string }).message_id
        if (rawMessageId) {
          const { data: msg } = await supabase
            .from('messages')
            .select('sub_channel_id, sub_channels(name)')
            .eq('id', rawMessageId)
            .single()
          const row = (msg ?? null) as { sub_channel_id?: string | null; sub_channels?: { name: string | null } | null } | null
          roomId = row?.sub_channel_id ?? null
          roomName = row?.sub_channels?.name ?? null
        }

        // The awaits above can outlive this effect (channel switch): a roll
        // from the old channel must not prepend into the new one's state.
        if (!mounted) return
        const newRoll: DiceRoll = {
          ...parsed.data,
          roller_character_name: null,
          sub_channel_id: roomId,
          sub_channel_name: roomName,
          roller: { character_name: characterName },
        }
        setRolls(prev => prev.some(roll => roll.id === newRoll.id)
          ? prev
          : [newRoll, ...prev].slice(0, 50))
      })
    const stopRealtime = subscribeWithRetry(realtimeChannel, `dice_rolls:${channelId}`, (status) => {
      if (status !== 'SUBSCRIBED') return
      if (firstSubscribe) {
        firstSubscribe = false
      } else {
        void fetchRolls()
      }
    })

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void fetchRolls()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      stopRealtime()
      void supabase.removeChannel(realtimeChannel)
    }
  }, [channelId, refetchKey])

  return { rolls, loading, error, refetch }
}
