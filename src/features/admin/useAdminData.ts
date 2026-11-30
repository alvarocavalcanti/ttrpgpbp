import { useEffect, useState, useCallback } from 'react'
import { z } from 'zod'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../auth/useAuth'
import type { Json } from '../../types/database'

const AdminChannelMembershipSchema = z.object({
  name: z.string(),
  character_name: z.string(),
  joined_at: z.string(),
  is_blocked: z.boolean(),
  is_active_player: z.boolean(),
})

export const AdminUserRowSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable(),
  email: z.string().nullable(),
  channel_count: z.number(),
  channels: z.array(AdminChannelMembershipSchema),
  last_login_at: z.string().nullable(),
  last_message_at: z.string().nullable(),
  message_count: z.number(),
  created_at: z.string(),
  is_suspended: z.boolean(),
  avatar_url: z.string().nullable(),
  server_admin: z.boolean(),
  email_verified: z.boolean(),
  provider: z.string().nullable(),
  email_opt_in: z.boolean().nullish(),
})

export const AdminAuditEntrySchema = z.object({
  id: z.string(),
  action: z.string(),
  reason: z.string().nullable(),
  admin_name: z.string().nullable(),
  created_at: z.string(),
})

export const AdminAbuseReportRowSchema = z.object({
  id: z.string(),
  reporter_id: z.string().nullable(),
  reporter_display_name: z.string().nullable(),
  reported_user_id: z.string().nullable(),
  reported_display_name: z.string().nullable(),
  channel_id: z.string().nullable(),
  channel_name: z.string().nullable(),
  message_id: z.string().nullable(),
  reason: z.string(),
  status: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
})

// A message row from admin_read_message / admin_list_user_messages. Channel and
// sender joins are LEFT (both survive deletion), so those fields can be null
// despite the RPC's non-null signature.
export const AdminMessageRowSchema = z.object({
  id: z.string(),
  channel_id: z.string().nullable(),
  channel_name: z.string().nullable(),
  content: z.string(),
  type: z.string(),
  is_deleted: z.boolean(),
  created_at: z.string(),
})

export const AdminMessageDetailSchema = AdminMessageRowSchema.extend({
  sender_id: z.string().nullable(),
  sender_display_name: z.string().nullable(),
})

export const AdminChannelRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  game_system: z.string(),
  gm_id: z.string().nullable(),
  member_count: z.number(),
  created_at: z.string(),
  last_message_at: z.string().nullable(),
  gm_display_name: z.string().nullable(),
  human_sender_count: z.number(),
  human_message_count: z.number(),
  // #674: the listing projection. These were returned by admin_list_channels
  // since Phase A but dropped by this schema until Phase 4b needed them.
  join_mode: z.string(),
  pending_request_count: z.number(),
  listing_takedown_at: z.string().nullable(),
  // The GM-authored listing copy. Nullish rather than nullable: a private
  // channel has none, and absent and null mean the same thing here.
  description: z.string().nullish(),
  constraints: z.string().nullish(),
})

export type AdminUser = z.infer<typeof AdminUserRowSchema>
export type AdminChannel = z.infer<typeof AdminChannelRowSchema>
export type AdminAuditEntry = z.infer<typeof AdminAuditEntrySchema>
export type AdminAbuseReport = z.infer<typeof AdminAbuseReportRowSchema>
export type AdminMessage = z.infer<typeof AdminMessageRowSchema>
export type AdminMessageDetail = z.infer<typeof AdminMessageDetailSchema>

// "New in the last 7 days" window for the admin stat cards. The cutoff is
// captured once per fetch inside the effect, never during render.
const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

// Data layer for the server admin console (ARCH-1): the admin_list_* queries,
// suspend/claim RPCs, and app_settings upserts live here; AdminView keeps the
// tabs, sorting, and toast UX.
export function useAdminData(isServerAdmin: boolean) {
  const { user, profile } = useAuth()
  const [users, setUsers] = useState<AdminUser[]>([])
  const [channels, setChannels] = useState<AdminChannel[]>([])
  const [reports, setReports] = useState<AdminAbuseReport[]>([])
  const [newUsers, setNewUsers] = useState(0)
  const [newChannels, setNewChannels] = useState(0)
  const [storageBytes, setStorageBytes] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Bumped by refetch() to re-run every admin RPC (error-state Retry).
  const [refetchKey, setRefetchKey] = useState(0)

  const refetch = useCallback(() => {
    setError(null)
    setLoading(true)
    setRefetchKey(key => key + 1)
  }, [])

  useEffect(() => {
    if (!isServerAdmin) return
    let mounted = true

    async function fetchData() {
      setLoading(true)
      setError(null)
      // Captured once per fetch: the "new in the last 7 days" cutoff is state,
      // not derived during render, so the stat cards stay stable instead of
      // shifting on unrelated re-renders.
      const cutoff = Date.now() - NEW_WINDOW_MS
      try {
        const [
          { data: userData, error: userError },
          { data: channelData, error: channelError },
          { data: reportData, error: reportError },
          { data: storageData, error: storageError }
        ] = await Promise.all([
          supabase.rpc('admin_list_users'),
          supabase.rpc('admin_list_channels'),
          supabase.rpc('admin_list_abuse_reports'),
          supabase.rpc('admin_get_image_storage_bytes'),
        ])
        if (userError) throw userError
        if (channelError) throw channelError
        if (reportError) throw reportError
        if (storageError) throw storageError
        // RPC payloads aren't runtime-validated; malformed data would crash
        // AdminView's useSort during render, so treat it as a load error
        // instead of trusting the cast.
        if (!Array.isArray(userData) || !Array.isArray(channelData) || !Array.isArray(reportData)) {
          throw new Error('Malformed admin data payload.')
        }
        if (mounted) {
          // Parse once: the Zod pass runs per fetch, and the new-this-week
          // counts are computed over the same validated lists.
          const parsedUsers = userData
            .map(u => AdminUserRowSchema.safeParse(u))
            .filter(r => r.success)
            .map(r => r.data)
          const parsedChannels = channelData
            .map(c => AdminChannelRowSchema.safeParse(c))
            .filter(r => r.success)
            .map(r => r.data)
          setUsers(parsedUsers)
          setChannels(parsedChannels)
          setReports(
            reportData
              .map(r => AdminAbuseReportRowSchema.safeParse(r))
              .filter(r => r.success)
              .map(r => r.data)
          )
          setNewUsers(parsedUsers.filter(u => new Date(u.created_at).getTime() > cutoff).length)
          setNewChannels(parsedChannels.filter(c => new Date(c.created_at).getTime() > cutoff).length)
          setStorageBytes(typeof storageData === 'number' ? storageData : 0)
        }
      } catch (err) {
        console.error('Error fetching admin data:', err)
        if (mounted) setError('Failed to load admin data.')
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetchData()
    return () => { mounted = false }
  }, [isServerAdmin, refetchKey])

  // Suspends/un-suspends a user; on success the list is updated in place.
  // A rejected RPC promise must flow through the same error contract as a
  // resolved-with-error response, otherwise the caller's toast never runs.
  const suspendUser = async (userId: string, suspend: boolean, reason: string) => {
    let rpcError: { message: string } | null = null
    try {
      rpcError = (await supabase.rpc('admin_suspend_user', {
        p_user_id: userId,
        p_suspend: suspend,
        p_reason: reason
      })).error
    } catch (err) {
      rpcError = err as { message: string }
    }
    if (rpcError) return rpcError
    setUsers(prev => prev.map(u =>
      u.id === userId ? { ...u, is_suspended: suspend } : u
    ))
    return null
  }

  // Claims an orphaned channel for the current admin; list updated in place.
  const claimChannel = async (channelId: string) => {
    let rpcError: { message: string } | null = null
    try {
      rpcError = (await supabase.rpc('admin_claim_channel', { p_channel_id: channelId })).error
    } catch (err) {
      rpcError = err as { message: string }
    }
    if (rpcError) return rpcError
    setChannels(prev => prev.map(c =>
      c.id === channelId ? { ...c, gm_id: user?.id ?? null, gm_display_name: profile?.display_name ?? 'You' } : c
    ))
    return null
  }

  // Takes a listing down (force-delist) or restores it. Both mutate the row in
  // place so the console reflects the new state without a refetch; the server
  // stamps/clears listing_takedown_at, which is what distinguishes a taken-down
  // listing from an ordinary private channel.
  const takedownChannel = async (channelId: string, reason: string) => {
    let rpcError: { message: string } | null = null
    try {
      rpcError = (await supabase.rpc('admin_takedown_channel', {
        p_channel_id: channelId,
        p_reason: reason
      })).error
    } catch (err) {
      rpcError = err as { message: string }
    }
    if (rpcError) return rpcError
    setChannels(prev => prev.map(c =>
      c.id === channelId
        ? {
            ...c,
            join_mode: 'invite',
            listing_takedown_at: new Date().toISOString(),
            // The server closes the open applications as part of the takedown,
            // so the count is stale the moment the marker is set.
            pending_request_count: 0,
          }
        : c
    ))
    return null
  }

  const restoreChannelListing = async (channelId: string) => {
    let rpcError: { message: string } | null = null
    try {
      rpcError = (await supabase.rpc('admin_restore_channel_listing', {
        p_channel_id: channelId
      })).error
    } catch (err) {
      rpcError = err as { message: string }
    }
    if (rpcError) return rpcError
    setChannels(prev => prev.map(c =>
      c.id === channelId ? { ...c, listing_takedown_at: null } : c
    ))
    return null
  }

  // Resolves or dismisses an abuse report; row updated in place. Mirrors
  // suspendUser's error contract so a rejected RPC promise still surfaces.
  const resolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    let rpcError: { message: string } | null = null
    try {
      rpcError = (await supabase.rpc('admin_resolve_abuse_report', {
        p_report_id: reportId,
        p_status: status
      })).error
    } catch (err) {
      rpcError = err as { message: string }
    }
    if (rpcError) return rpcError
    setReports(prev => prev.map(r =>
      r.id === reportId ? { ...r, status } : r
    ))
    return null
  }

  // Reads a single message for report investigation. Returns the message, null
  // when it no longer exists, or an error string (same contract as
  // getUserHistory so callers handle one shape).
  const readMessage = async (messageId: string): Promise<AdminMessageDetail | string | null> => {
    const { data, error } = await supabase.rpc('admin_read_message', { p_message_id: messageId })
    if (error) return error.message
    if (!Array.isArray(data) || data.length === 0) return null
    const parsed = AdminMessageDetailSchema.safeParse(data[0])
    return parsed.success ? parsed.data : 'Failed to load the message.'
  }

  // Paged message history for a user, newest first. Returns rows or an error
  // string. Pass the oldest created_at + id seen so far as `before`/`beforeId`
  // to page; the id breaks ties between rows sharing a timestamp.
  const listUserMessages = async (
    userId: string,
    options?: { before?: string; beforeId?: string; limit?: number }
  ): Promise<AdminMessage[] | string> => {
    const { data, error } = await supabase.rpc('admin_list_user_messages', {
      p_user_id: userId,
      p_before: options?.before,
      p_before_id: options?.beforeId,
      p_limit: options?.limit ?? 50,
    })
    if (error) return error.message
    if (!Array.isArray(data)) return 'Failed to load message history.'
    return data
      .map(m => AdminMessageRowSchema.safeParse(m))
      .filter(r => r.success)
      .map(r => r.data)
  }

  const upsertSettings = async (entries: { key: string; value: Json }[]) => {
    const { error: upsertError } = await supabase
      .from('app_settings')
      .upsert(entries, { onConflict: 'key' })
    return upsertError
  }

  // Fetches a single user's audit history (suspend/unsuspend actions). Returns
  // a validated list on success, or an error message string on failure so the
  // modal can show a friendly error without crashing.
  const getUserHistory = async (userId: string): Promise<AdminAuditEntry[] | string> => {
    const { data, error } = await supabase.rpc('admin_get_user_history', { p_user_id: userId })
    if (error) return error.message
    if (!Array.isArray(data)) return 'Failed to load audit history.'
    const entries = data
      .map(e => AdminAuditEntrySchema.safeParse(e))
      .filter(r => r.success)
      .map(r => r.data)
    return entries
  }

  return { users, channels, reports, newUsers, newChannels, storageBytes, loading, error, refetch, suspendUser, claimChannel, resolveReport, takedownChannel, restoreChannelListing, upsertSettings, getUserHistory, readMessage, listUserMessages }
}
