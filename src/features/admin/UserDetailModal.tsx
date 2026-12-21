import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Avatar } from '../../components/Avatar'
import { TextPromptSheet } from '../../components/TextPromptSheet'
import { MAX_ADMIN_SUSPEND_REASON_LENGTH } from '../../constants'
import type { AdminUser, AdminAuditEntry, AdminMessage } from './useAdminData'

interface UserDetailModalProps {
  user: AdminUser
  onClose: () => void
  // Resolves to true on success; shows a toast and updates the list in place.
  onSuspend: (targetUser: AdminUser, reason: string) => Promise<boolean>
  getUserHistory: (userId: string) => Promise<AdminAuditEntry[] | string>
  listUserMessages: (userId: string, options?: { before?: string; beforeId?: string; limit?: number }) => Promise<AdminMessage[] | string>
}

// Page size for the message history. The RPC pages by `created_at < before`, so
// a full page means there may be older rows to fetch.
const MESSAGE_PAGE_SIZE = 50

function formatDate(value: string | null): string {
  if (!value) return 'Never'
  return new Date(value).toLocaleString()
}

// Labels for the audit actions that can appear in a user's history. Anything
// unlisted falls back to its raw action name — never to "Unsuspended", which
// mislabelled every read-audit row. csam_match_blocked is legacy (no new rows
// since the scanner was removed) but stays labelled so old entries keep their
// meaning.
const ACTION_LABELS: Record<string, string> = {
  suspend_user: 'Suspended',
  unsuspend_user: 'Unsuspended',
  list_user_messages: 'Viewed message history',
  read_message: 'Viewed a reported message',
  read_image: 'Viewed a reported image',
  csam_match_blocked: 'Upload blocked and account suspended',
}

// Detail view for a single user opened from the admin Users table (issue
// #460): surfaces email + verification, provider, role/status flags, login &
// activity, channel memberships, moderation history, and the suspend action.
export function UserDetailModal({ user, onClose, onSuspend, getUserHistory, listUserMessages }: UserDetailModalProps) {
  const [history, setHistory] = useState<AdminAuditEntry[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [messages, setMessages] = useState<AdminMessage[]>([])
  const [messagesError, setMessagesError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [messagesLoading, setMessagesLoading] = useState(true)
  const [messagesLoadingMore, setMessagesLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [showSuspendSheet, setShowSuspendSheet] = useState(false)
  // Bumped by each section's Retry button to re-run its fetch.
  const [historyReloadKey, setHistoryReloadKey] = useState(0)
  const [messagesReloadKey, setMessagesReloadKey] = useState(0)

  useEffect(() => {
    let mounted = true
    // Reset stale state when a different user opens while this modal is still
    // mounted, so the previous user's history/error never flashes.
    setHistory([])
    setHistoryError(null)
    setHistoryLoading(true)
    getUserHistory(user.id)
      .then(result => {
        if (!mounted) return
        if (typeof result === 'string') {
          setHistoryError(result)
        } else {
          setHistory(result)
        }
        setHistoryLoading(false)
      })
      .catch(() => {
        if (!mounted) return
        setHistoryError('Failed to load audit history.')
        setHistoryLoading(false)
      })
    return () => { mounted = false }
  }, [user.id, getUserHistory, historyReloadKey])

  useEffect(() => {
    let mounted = true
    // Same reset-on-user-change contract as the audit history above.
    setMessages([])
    setMessagesError(null)
    setLoadMoreError(null)
    setHasMore(false)
    setMessagesLoading(true)
    listUserMessages(user.id, { limit: MESSAGE_PAGE_SIZE })
      .then(result => {
        if (!mounted) return
        if (typeof result === 'string') {
          setMessagesError(result)
        } else {
          setMessages(result)
          setHasMore(result.length === MESSAGE_PAGE_SIZE)
        }
        setMessagesLoading(false)
      })
      .catch(() => {
        if (!mounted) return
        setMessagesError('Failed to load message history.')
        setMessagesLoading(false)
      })
    return () => { mounted = false }
  }, [user.id, listUserMessages, messagesReloadKey])

  const blockedChannelCount = user.channels.filter(c => c.is_blocked).length
  const name = user.display_name?.trim() || user.email?.trim() || 'Unknown user'

  // Loads the next page (older messages) and appends it. Rows are newest-first,
  // so the oldest loaded row is the cursor; the id breaks ties between rows that
  // share a timestamp. Failures surface inline and leave the loaded list intact
  // rather than blanking what the admin was reading.
  const handleLoadOlder = async () => {
    const oldest = messages[messages.length - 1]
    if (!oldest) return
    setMessagesLoadingMore(true)
    setLoadMoreError(null)
    try {
      const result = await listUserMessages(user.id, {
        before: oldest.created_at,
        beforeId: oldest.id,
        limit: MESSAGE_PAGE_SIZE,
      })
      if (typeof result === 'string') {
        setLoadMoreError(result)
        return
      }
      setMessages(prev => [...prev, ...result])
      setHasMore(result.length === MESSAGE_PAGE_SIZE)
    } catch {
      setLoadMoreError('Failed to load message history.')
    } finally {
      setMessagesLoadingMore(false)
    }
  }

  const handleConfirmSuspend = async (reason: string) => {
    const ok = await onSuspend(user, reason)
    if (ok) setShowSuspendSheet(false)
  }

  return (
    <BottomSheet title={name} onClose={onClose}>
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Avatar
            src={user.avatar_url ?? undefined}
            alt={name}
            className="h-12 w-12 rounded-full"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-surface-900 dark:text-surface-100 truncate">{name}</p>
            <p className="text-xs text-surface-500 dark:text-surface-400">
              {user.email ?? 'No email on file'}
              {user.email_verified ? ' · verified' : ' · unverified'}
              {user.provider ? ` · ${user.provider}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
            user.email_opt_in
              ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400'
              : 'bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-300'
          }`}>
            Email updates: {user.email_opt_in ? 'opted in' : 'not opted in'}
          </span>
          {user.is_suspended && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200">Suspended</span>
          )}
          {user.server_admin && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary-100 dark:bg-primary-900 text-primary-800 dark:text-primary-200">Admin</span>
          )}
          {blockedChannelCount > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200">
              Blocked from {blockedChannelCount} channel{blockedChannelCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-surface-500 dark:text-surface-400">Last login</dt>
            <dd className="text-sm text-surface-900 dark:text-surface-100">{formatDate(user.last_login_at)}</dd>
          </div>
          <div>
            <dt className="text-xs text-surface-500 dark:text-surface-400">Last activity</dt>
            <dd className="text-sm text-surface-900 dark:text-surface-100">{formatDate(user.last_message_at)}</dd>
          </div>
          <div>
            <dt className="text-xs text-surface-500 dark:text-surface-400">Joined</dt>
            <dd className="text-sm text-surface-900 dark:text-surface-100">{formatDate(user.created_at)}</dd>
          </div>
          <div>
            <dt className="text-xs text-surface-500 dark:text-surface-400">Messages sent</dt>
            <dd className="text-sm text-surface-900 dark:text-surface-100">{user.message_count}</dd>
          </div>
        </dl>

        <div>
          <h4 className="text-xs font-medium uppercase tracking-wider text-surface-500 dark:text-surface-400 mb-2">Channels ({user.channels.length})</h4>
          {user.channels.length === 0 ? (
            <p className="text-sm text-surface-500 dark:text-surface-400">Not in any channels.</p>
          ) : (
            <ul className="space-y-1">
              {user.channels.map(c => (
                <li key={`${c.name}-${c.character_name}`} className="text-sm text-surface-900 dark:text-surface-100 flex items-center gap-2">
                  <span className="truncate">
                    {c.name}
                    {c.character_name ? ` — ${c.character_name}` : ''}
                  </span>
                  {c.is_blocked && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 shrink-0">Blocked</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="text-xs font-medium uppercase tracking-wider text-surface-500 dark:text-surface-400 mb-2">History</h4>
          {historyLoading ? (
            <div className="flex justify-center py-4">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-600 dark:border-primary-500"></div>
            </div>
          ) : historyError ? (
            <div className="flex items-center gap-3 text-sm text-red-600 dark:text-red-400" role="alert">
              <span>{historyError}</span>
              <button
                type="button"
                onClick={() => setHistoryReloadKey(key => key + 1)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline"
              >
                Retry
              </button>
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-surface-500 dark:text-surface-400">No moderation history.</p>
          ) : (
            <ul className="space-y-2">
              {history.map(h => (
                <li key={h.id} className="text-sm">
                  <span className="text-surface-900 dark:text-surface-100">
                    {ACTION_LABELS[h.action] ?? h.action}
                  </span>
                  {h.admin_name ? <span className="text-surface-500 dark:text-surface-400"> by {h.admin_name}</span> : null}
                  <span className="text-surface-500 dark:text-surface-400"> · {formatDate(h.created_at)}</span>
                  {h.reason ? <span className="block text-surface-500 dark:text-surface-400">{h.reason}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="text-xs font-medium uppercase tracking-wider text-surface-500 dark:text-surface-400 mb-2">Message history</h4>
          {messagesLoading ? (
            <div className="flex justify-center py-4">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-600 dark:border-primary-500"></div>
            </div>
          ) : messagesError ? (
            <div className="flex items-center gap-3 text-sm text-red-600 dark:text-red-400" role="alert">
              <span>{messagesError}</span>
              <button
                type="button"
                onClick={() => setMessagesReloadKey(key => key + 1)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline"
              >
                Retry
              </button>
            </div>
          ) : messages.length === 0 ? (
            <p className="text-sm text-surface-500 dark:text-surface-400">No messages found.</p>
          ) : (
            <ul className="space-y-3">
              {messages.map(m => (
                <li key={m.id} className="text-sm">
                  <span className="text-xs text-surface-500 dark:text-surface-400">
                    {m.channel_name ? `${m.channel_name} · ` : ''}{formatDate(m.created_at)}{m.is_deleted ? ' · deleted' : ''}
                  </span>
                  <p className="text-surface-900 dark:text-surface-100 whitespace-pre-wrap break-words">{m.content}</p>
                </li>
              ))}
            </ul>
          )}
          {!messagesLoading && !messagesError && hasMore && (
            <button
              type="button"
              onClick={() => { void handleLoadOlder() }}
              disabled={messagesLoadingMore}
              className="mt-3 w-full rounded-md border border-surface-300 dark:border-surface-600 px-3 py-2 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {messagesLoadingMore ? 'Loading…' : 'Load older messages'}
            </button>
          )}
          {loadMoreError && (
            <p className="mt-2 text-sm text-red-600 dark:text-red-400">{loadMoreError}</p>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowSuspendSheet(true)}
            className={`px-4 py-2 border rounded-md text-sm font-medium ${
              user.is_suspended
                ? 'border-surface-300 text-surface-700 bg-white hover:bg-surface-50 dark:bg-surface-800 dark:text-surface-300 dark:border-surface-600 dark:hover:bg-surface-700'
                : 'border-transparent text-white bg-red-600 hover:bg-red-700 focus:ring-red-500'
            } focus:outline-none focus:ring-2 focus:ring-offset-2`}
          >
            {user.is_suspended ? 'Unsuspend' : 'Suspend'}
          </button>
        </div>
      </div>

      {showSuspendSheet && (
        <TextPromptSheet
          title={`${user.is_suspended ? 'Unsuspend' : 'Suspend'} ${name}?`}
          label="Reason"
          placeholder="Reason (optional)"
          maxLength={MAX_ADMIN_SUSPEND_REASON_LENGTH}
          confirmLabel={user.is_suspended ? 'Unsuspend' : 'Suspend'}
          onConfirm={(reason) => { void handleConfirmSuspend(reason) }}
          onClose={() => setShowSuspendSheet(false)}
        />
      )}
    </BottomSheet>
  )
}
