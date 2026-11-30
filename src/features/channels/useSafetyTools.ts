import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import type { Database } from '../../types/database'

type SafetyTools = Database['public']['Tables']['channel_safety_tools']['Row']

// Shared fetch/upsert for the Lines & Veils channel safety tools row.
// `enabled` lets callers defer the fetch (e.g. until the Safety tab opens).
//
// `loaded` reports a *successful* read — a row or no row at all. Callers that
// write safety fields back must gate on it: while the read is pending or after
// it failed, the in-memory values are unknown, and sending them would overwrite
// the stored text with blanks.
export function useSafetyTools(channelId: string | undefined, enabled = true) {
  const [safetyTools, setSafetyTools] = useState<SafetyTools | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Bumped by refetch() to re-run the read (error-state Retry).
  const [refetchKey, setRefetchKey] = useState(0)

  const refetch = useCallback(() => {
    setError(null)
    setLoading(true)
    setRefetchKey(key => key + 1)
  }, [])

  useEffect(() => {
    let mounted = true
    if (!channelId || !enabled) {
      setLoading(false)
      return
    }
    const cid = channelId
    // A new read starts from nothing: keeping the previous channel's row (or a
    // stale `loaded`) would report a settled read for data it never read.
    setSafetyTools(null)
    setLoaded(false)
    setError(null)
    setLoading(true)

    async function fetchSafetyTools() {
      const { data, error } = await supabase
        .from('channel_safety_tools')
        .select('*')
        .eq('channel_id', cid)
        .maybeSingle()
      if (error) {
        console.error('Failed to fetch safety tools:', error)
        if (mounted) setError('Failed to load safety tools.')
      } else if (mounted) {
        setSafetyTools(data)
        setLoaded(true)
      }
      if (mounted) setLoading(false)
    }

    fetchSafetyTools()
    return () => { mounted = false }
  }, [channelId, enabled, refetchKey])

  return { safetyTools, loading, loaded, error, refetch }
}
