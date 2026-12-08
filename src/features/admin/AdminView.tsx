import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom'
import { useToast } from '../../contexts/ToastContext'
import { useAppSetting } from '../../hooks/useAppSetting'
import { useIsServerAdmin } from '../../hooks/useIsServerAdmin'
import { TextPromptSheet } from '../../components/TextPromptSheet'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { BottomSheet } from '../../components/BottomSheet'
import { MAX_ADMIN_SUSPEND_REASON_LENGTH } from '../../constants'
import { copyToClipboard } from '../../lib/clipboard'
import { gameSystemLabelOrRaw } from '../channels/lobbyFormat'
import { ListingBadge } from './ListingBadge'
import { useAdminData, type AdminChannel, type AdminUser, type AdminAbuseReport, type AdminMessageDetail } from './useAdminData'
import { useAdminArchivedChannels } from './useAdminArchivedChannels'
import { UserDetailModal } from './UserDetailModal'

type Tab = 'users' | 'channels' | 'archived' | 'reports' | 'settings'
type SortDir = 'asc' | 'desc'
type UserFilter = 'all' | 'active' | 'inactive' | 'suspended'
// #674: a channel is listed, private, or in the taken-down state (an admin removed its listing,
// which is what the marker distinguishes from an ordinary private one).
type ChannelListingFilter = 'all' | 'listed' | 'private'

// #788: the console's list state lives in the URL, so opening a channel and
// coming back (the in-app link or the browser's Back button) restores the same
// tab, filters, search and sort. Only non-default values are written, which
// keeps a plain visit at a bare /admin.
const ADMIN_TABS: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Users' },
  { id: 'channels', label: 'Channels' },
  { id: 'archived', label: 'Archived' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
]
const TAB_PARAM_VALUES: Tab[] = ADMIN_TABS.map(t => t.id)
const USER_FILTERS: UserFilter[] = ['all', 'active', 'inactive', 'suspended']
const LISTING_FILTERS: ChannelListingFilter[] = ['all', 'listed', 'private']
const USER_SORT_KEYS = ['display_name', 'channel_count', 'created_at'] as const
const CHANNEL_SORT_KEYS = ['name', 'game_system', 'gm_display_name', 'member_count', 'join_mode', 'created_at', 'last_message_at'] as const
const ARCHIVED_SORT_KEYS = ['name', 'game_system', 'gm_display_name', 'member_count', 'created_at', 'last_message_at'] as const

function isSortDir(value: string | null): value is SortDir {
  return value === 'asc' || value === 'desc'
}

// Reads "<prefix>Sort"/"<prefix>Dir" from the URL, falling back when the value
// is absent or not a column this table actually sorts on.
function sortFromParams<K extends string>(
  params: URLSearchParams,
  prefix: string,
  allowed: readonly K[],
  fallbackKey: K,
  fallbackDir: SortDir,
): { key: K; dir: SortDir } {
  const key = params.get(`${prefix}Sort`)
  const dir = params.get(`${prefix}Dir`)
  return {
    key: key && (allowed as readonly string[]).includes(key) ? (key as K) : fallbackKey,
    dir: isSortDir(dir) ? dir : fallbackDir,
  }
}

function oneOf<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return value && (values as readonly string[]).includes(value) ? (value as T) : fallback
}

const INACTIVE_DAYS = 30

// "Active channel" mirrors the usage-report skill's RECENT_WINDOW variant: >=2
// distinct human senders and >=15 non-system human messages, both within the
// last 14 days. The window is applied server-side in admin_list_channels
// (#808); the counts below are already windowed. Keep in sync with the skill's
// usage.sql.
const ACTIVE_CHANNEL_MIN_SENDERS = 2
const ACTIVE_CHANNEL_MIN_MESSAGES = 15

// DB statuses stay pending/resolved/dismissed; the console speaks player-facing
// "Open / Actioned / Dismissed".
const REPORT_STATUS_LABELS: Record<string, string> = {
  pending: 'Open',
  resolved: 'Actioned',
  dismissed: 'Dismissed',
}

const REPORT_STATUS_CLASSES: Record<string, string> = {
  pending: 'bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200',
  resolved: 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200',
  dismissed: 'bg-surface-100 dark:bg-surface-700 text-surface-700 dark:text-surface-300',
}

function reportStatusLabel(status: string): string {
  return REPORT_STATUS_LABELS[status] ?? status
}

function useSort<T>(data: T[], initialKey: keyof T, initialDir: SortDir = 'asc') {
  const [sortKey, setSortKey] = useState<keyof T>(initialKey)
  const [sortDir, setSortDir] = useState<SortDir>(initialDir)

  const handleSort = (key: keyof T) => {
    if (key === sortKey) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  // Stable: the URL-sync effect applies a URL's sort without re-subscribing.
  const setSort = useCallback((key: keyof T, dir: SortDir) => {
    setSortKey(key)
    setSortDir(dir)
  }, [])

  const sorted = [...data].sort((a, b) => {
    const av = a[sortKey]
    const bv = b[sortKey]
    // #788: missing values always sink, in both directions. "Most recent
    // first" must not put never-active channels on top.
    if (av === null || av === undefined) return bv === null || bv === undefined ? 0 : 1
    if (bv === null || bv === undefined) return -1
    const cmp = typeof av === 'number' && typeof bv === 'number'
      ? av - bv
      : String(av).localeCompare(String(bv), undefined, { numeric: true })
    return sortDir === 'asc' ? cmp : -cmp
  })

  return { sorted, sortKey, sortDir, handleSort, setSort }
}

function SortHeader<T>({ label, sortKey, activeKey, sortDir, onSort }: {
  label: string
  sortKey: keyof T
  activeKey: keyof T
  sortDir: SortDir
  onSort: (key: keyof T) => void
}) {
  const isActive = activeKey === sortKey
  return (
    <th
      className="text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider"
      aria-sort={isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="w-full px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider cursor-pointer select-none hover:text-surface-700 dark:hover:text-surface-300 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500"
      >
        {label} {isActive ? (sortDir === 'asc' ? '▲' : '▼') : ''}
      </button>
    </th>
  )
}

// A user is Inactive when they never signed in or their last login predates the
// cutoff. Suspended takes precedence; anything else is Active.
function userStatus(u: AdminUser): Exclude<UserFilter, 'all'> {
  if (u.is_suspended) return 'suspended'
  const lastLogin = u.last_login_at ? new Date(u.last_login_at).getTime() : 0
  if (!lastLogin || Date.now() - lastLogin > INACTIVE_DAYS * 24 * 60 * 60 * 1000) return 'inactive'
  return 'active'
}

function isActiveChannel(c: AdminChannel): boolean {
  return c.human_sender_count >= ACTIVE_CHANNEL_MIN_SENDERS && c.human_message_count >= ACTIVE_CHANNEL_MIN_MESSAGES
}


export function AdminView() {
  const navigate = useNavigate()
  const location = useLocation()
  const { addToast } = useToast()
  // #788: initial list state comes from the URL (see TAB_PARAM_VALUES above).
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => oneOf(TAB_PARAM_VALUES, searchParams.get('tab'), 'users'))
  const [channelLimit, setChannelLimit] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const { value: maxChannels, loading: settingsLoading } = useAppSetting<number>('max_channels_per_user', 10)
  const { value: imageUploadingEnabled, loading: imageSettingsLoading } = useAppSetting<boolean>('image_uploading_enabled', false)
  const { value: imageMaxSizeMb } = useAppSetting<number>('image_max_size_mb', 5)
  const { value: imageRetentionDays } = useAppSetting<number>('image_retention_days', 0)
  const [imageUploadEnabled, setImageUploadEnabled] = useState(false)
  const [imageMaxSize, setImageMaxSize] = useState('5')
  const [imageRetention, setImageRetention] = useState('0')
  const [isSavingImages, setIsSavingImages] = useState(false)
  // Bounds are validated at save and the message renders under its own field.
  // A toast cannot point at the input the admin has to fix.
  const [limitError, setLimitError] = useState<string | null>(null)
  const [imageSizeError, setImageSizeError] = useState<string | null>(null)
  const [retentionError, setRetentionError] = useState<string | null>(null)
  const [detailUser, setDetailUser] = useState<AdminUser | null>(null)
  const [suspendReport, setSuspendReport] = useState<AdminAbuseReport | null>(null)
  const [viewedMessage, setViewedMessage] = useState<AdminMessageDetail | null>(null)
  const [viewMessageLoading, setViewMessageLoading] = useState(false)
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [filter, setFilter] = useState<UserFilter>(() => oneOf(USER_FILTERS, searchParams.get('status'), 'all'))
  const [activeOnly, setActiveOnly] = useState(() => searchParams.get('active') === '1')
  // #674: All / Listed / Private, mirroring the users-tab status filter.
  const [channelListingFilter, setChannelListingFilter] = useState<ChannelListingFilter>(() => oneOf(LISTING_FILTERS, searchParams.get('listing'), 'all'))
  // One prompt serves both the channels tab and a listing report: the target is
  // whichever channel is being taken down.
  const [takedownTarget, setTakedownTarget] = useState<{ id: string; name: string } | null>(null)
  // Guards the takedown/restore round-trips: a double click would otherwise fire
  // two RPCs, and each one writes its own audit_logs row.
  const [channelActionPending, setChannelActionPending] = useState(false)
  // #855: claiming an orphaned channel makes the admin its GM and resolving or
  // dismissing a report closes it, so both ask before writing.
  const [claimTarget, setClaimTarget] = useState<{ id: string; name: string } | null>(null)
  const [reportAction, setReportAction] = useState<{ report: AdminAbuseReport; status: 'resolved' | 'dismissed' } | null>(null)
  // ?user=<id> deep link from system alerts (#562 P1): opens that user's
  // detail modal once the list is loaded.
  const deepLinkedUserId = searchParams.get('user')
  // The replace navigation that consumes the link lands a few renders after
  // the modal opens; without this guard, closing the modal in between would
  // reopen it from the still-present param.
  const consumedDeepLink = useRef<string | null>(null)
  const tabListRef = useRef<HTMLDivElement>(null)

  const { isServerAdmin, loading: adminLoading } = useIsServerAdmin()

  const { users, channels, reports, newUsers, newChannels, storageBytes, loading, error, refetch, suspendUser, claimChannel, resolveReport, takedownChannel, restoreChannelListing, upsertSettings, getUserHistory, readMessage, listUserMessages } = useAdminData(isServerAdmin)
  // Issue #611: archived channels have their own fetch state so a
  // broken/late RPC degrades only this tab, never the whole console.
  const { archivedChannels, loading: archivedLoading, error: archivedError, refetch: refetchArchived } = useAdminArchivedChannels(isServerAdmin)

  // #788: sort state restores from the URL alongside the tab and filters.
  // Channels default to most-recently-active instead of name ascending.
  const userSortState = sortFromParams(searchParams, 'u', USER_SORT_KEYS, 'display_name', 'asc')
  const channelSortState = sortFromParams(searchParams, 'c', CHANNEL_SORT_KEYS, 'last_message_at', 'desc')
  const archivedSortState = sortFromParams(searchParams, 'a', ARCHIVED_SORT_KEYS, 'name', 'asc')

  const userSort = useSort(users, userSortState.key, userSortState.dir)
  const channelSort = useSort(channels, channelSortState.key, channelSortState.dir)
  const archivedSort = useSort(archivedChannels, archivedSortState.key, archivedSortState.dir)
  const { setSort: setUserSort } = userSort
  const { setSort: setChannelSort } = channelSort
  const { setSort: setArchivedSort } = archivedSort

  // The URL this view last read or wrote. Any other value in the address bar
  // is a change we have not applied yet: a browser Back between two console
  // URLs, or a link from elsewhere. The mirror below must not overwrite it
  // with the state it has not caught up with.
  const appliedSearchRef = useRef<string>(searchParams.toString())
  // Set while an adopted URL's state updates are still pending. The mirror must
  // sit out that render: its state is the previous view's, and writing it would
  // overwrite the history entry we just adopted.
  const adoptingRef = useRef(false)
  // Stable writer so both the deep-link consumer and the mirror agree on what
  // this view last wrote.
  const writeParams = useCallback((params: URLSearchParams) => {
    appliedSearchRef.current = params.toString()
    setSearchParams(params, { replace: true })
  }, [setSearchParams])

  useEffect(() => {
    // A failed load leaves users empty: don't consume the link or cry
    // not-found over what was never fetched.
    if (loading || error || !deepLinkedUserId || detailUser) return
    if (consumedDeepLink.current === deepLinkedUserId) return
    consumedDeepLink.current = deepLinkedUserId
    // Consume the link on first sight: closing the modal must never reopen
    // it, even while the replace navigation below is still in flight. Only the
    // user key goes, so the rest of the restored console state stays put.
    const remainingParams = new URLSearchParams(searchParams)
    remainingParams.delete('user')
    writeParams(remainingParams)
    const found = users.find(u => u.id === deepLinkedUserId)
    if (found) {
      setTab('users')
      setDetailUser(found)
    } else {
      // Alert links can outlive their target (a deleted account): say so
      // instead of silently swallowing the link.
      addToast('That user could not be found. They may have deleted their account.', 'error')
    }
  }, [loading, error, deepLinkedUserId, users, detailUser, searchParams, writeParams, addToast])

  // Adopt the URL when it changed under us. Without this, navigating between
  // two /admin URLs would keep the previous tab, and the mirror would then
  // rewrite the new entry with that stale state.
  useEffect(() => {
    const current = searchParams.toString()
    if (current === appliedSearchRef.current) return
    appliedSearchRef.current = current
    const nextTab = oneOf(TAB_PARAM_VALUES, searchParams.get('tab'), 'users')
    const nextSearch = searchParams.get('q') ?? ''
    const nextFilter = oneOf(USER_FILTERS, searchParams.get('status'), 'all')
    const nextActiveOnly = searchParams.get('active') === '1'
    const nextListing = oneOf(LISTING_FILTERS, searchParams.get('listing'), 'all')
    // A URL that differs only in params this view does not track (a deep link's
    // ?user=, a stray utm) has nothing to adopt.
    const changed =
      nextTab !== tab ||
      nextSearch !== search ||
      nextFilter !== filter ||
      nextActiveOnly !== activeOnly ||
      nextListing !== channelListingFilter ||
      userSortState.key !== userSort.sortKey || userSortState.dir !== userSort.sortDir ||
      channelSortState.key !== channelSort.sortKey || channelSortState.dir !== channelSort.sortDir ||
      archivedSortState.key !== archivedSort.sortKey || archivedSortState.dir !== archivedSort.sortDir
    if (!changed) return
    // Armed before the updates land: the mirror must sit out the render that
    // still carries the previous view's state. `changed` guarantees the next
    // render reaches the mirror, which clears it.
    adoptingRef.current = true
    setTab(nextTab)
    setSearch(nextSearch)
    setFilter(nextFilter)
    setActiveOnly(nextActiveOnly)
    setChannelListingFilter(nextListing)
    setUserSort(userSortState.key, userSortState.dir)
    setChannelSort(channelSortState.key, channelSortState.dir)
    setArchivedSort(archivedSortState.key, archivedSortState.dir)
  }, [
    searchParams, tab, search, filter, activeOnly, channelListingFilter,
    userSortState.key, userSortState.dir, userSort.sortKey, userSort.sortDir,
    channelSortState.key, channelSortState.dir, channelSort.sortKey, channelSort.sortDir,
    archivedSortState.key, archivedSortState.dir, archivedSort.sortKey, archivedSort.sortDir,
    setUserSort, setChannelSort, setArchivedSort,
  ])

  // Mirror the list state into the URL. Defaults are omitted so a plain visit
  // stays at /admin, and the deep link's ?user= is preserved until consumed.
  useEffect(() => {
    // Sit out the render that follows an adoption: this render still carries
    // the previous view's state, and writing it would overwrite the entry we
    // just adopted. The next render has the adopted values and mirrors them.
    if (adoptingRef.current) {
      adoptingRef.current = false
      return
    }
    // An external URL change is applied by the effect above first.
    if (searchParams.toString() !== appliedSearchRef.current) return
    const next = new URLSearchParams()
    if (tab !== 'users') next.set('tab', tab)
    if (search) next.set('q', search)
    if (filter !== 'all') next.set('status', filter)
    if (activeOnly) next.set('active', '1')
    if (channelListingFilter !== 'all') next.set('listing', channelListingFilter)
    if (userSort.sortKey !== 'display_name' || userSort.sortDir !== 'asc') {
      next.set('uSort', String(userSort.sortKey))
      next.set('uDir', userSort.sortDir)
    }
    if (channelSort.sortKey !== 'last_message_at' || channelSort.sortDir !== 'desc') {
      next.set('cSort', String(channelSort.sortKey))
      next.set('cDir', channelSort.sortDir)
    }
    if (archivedSort.sortKey !== 'name' || archivedSort.sortDir !== 'asc') {
      next.set('aSort', String(archivedSort.sortKey))
      next.set('aDir', archivedSort.sortDir)
    }
    const linkedUser = searchParams.get('user')
    // A link already consumed by the effect above must not ride along in later
    // writes: the address bar would keep ?user=, and a reload would reopen the
    // modal (the consumed marker resets on mount).
    if (linkedUser && consumedDeepLink.current !== linkedUser) next.set('user', linkedUser)
    if (next.toString() !== searchParams.toString()) {
      writeParams(next)
    }
  }, [
    tab, search, filter, activeOnly, channelListingFilter,
    userSort.sortKey, userSort.sortDir,
    channelSort.sortKey, channelSort.sortDir,
    archivedSort.sortKey, archivedSort.sortDir,
    searchParams, writeParams,
  ])

  useEffect(() => {
    if (adminLoading) return
    if (!isServerAdmin) {
      navigate('/', { replace: true })
      return
    }
    setChannelLimit(String(maxChannels))
    setImageUploadEnabled(Boolean(imageUploadingEnabled))
    setImageMaxSize(String(imageMaxSizeMb))
    setImageRetention(String(imageRetentionDays))
  }, [isServerAdmin, adminLoading, maxChannels, imageUploadingEnabled, imageMaxSizeMb, imageRetentionDays, navigate])

  if (adminLoading) return null
  if (!isServerAdmin) return null

  const handleSaveLimit = async () => {
    setLimitError(null)
    const value = Number(channelLimit)
    if (!Number.isInteger(value) || value < 10) {
      setLimitError('Maximum channels per user must be at least 10.')
      return
    }
    setIsSaving(true)
    try {
      const upsertError = await upsertSettings([{ key: 'max_channels_per_user', value }])
      if (upsertError) throw upsertError
      addToast('Channel limit updated. Existing members are kept in their channels.', 'success')
    } catch (err) {
      console.error('Error saving channel limit:', err)
      addToast('Failed to update channel limit.', 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveImageSettings = async () => {
    setImageSizeError(null)
    setRetentionError(null)
    const mb = Number(imageMaxSize)
    if (!Number.isInteger(mb) || mb < 1 || mb > 50) {
      setImageSizeError('Maximum image size must be between 1 and 50 MB.')
      return
    }
    const retention = Number(imageRetention)
    if (!Number.isInteger(retention) || retention < 0 || retention > 365) {
      setRetentionError('Image retention must be between 0 and 365 days.')
      return
    }
    setIsSavingImages(true)
    try {
      const upsertError = await upsertSettings([
        { key: 'image_uploading_enabled', value: imageUploadEnabled },
        { key: 'image_max_size_mb', value: mb },
        { key: 'image_retention_days', value: retention },
      ])
      if (upsertError) throw upsertError
      addToast('Image upload settings updated.', 'success')
    } catch (err) {
      console.error('Error saving image settings:', err)
      addToast('Failed to update image upload settings.', 'error')
    } finally {
      setIsSavingImages(false)
    }
  }

  const handleSuspend = async (targetUser: AdminUser, reason: string): Promise<boolean> => {
    const action = targetUser.is_suspended ? 'Unsuspend' : 'Suspend'
    const rpcError = await suspendUser(targetUser.id, !targetUser.is_suspended, reason || 'No reason provided')
    if (rpcError) {
      console.error(`Error ${action.toLowerCase()}ing user:`, rpcError)
      addToast(`Failed to ${action.toLowerCase()} user.`, 'error')
      return false
    }
    addToast(`User ${action.toLowerCase()}ed successfully.`, 'success')
    setDetailUser(prev => (prev && prev.id === targetUser.id ? { ...prev, is_suspended: !prev.is_suspended } : prev))
    return true
  }

  const handleClaimChannel = async (channelId: string) => {
    const rpcError = await claimChannel(channelId)
    if (rpcError) {
      console.error('Error claiming channel:', rpcError)
      addToast('Failed to claim channel.', 'error')
      return
    }
    addToast('Channel claimed. You are now the GM.', 'success')
  }

  // #674: take a listing down (force-delist, audited) or put it back, so a
  // mistaken takedown is recoverable from the console.
  const handleTakedown = async (reason: string) => {
    if (!takedownTarget || channelActionPending) return
    setChannelActionPending(true)
    try {
      const rpcError = await takedownChannel(takedownTarget.id, reason.trim() || 'No reason provided')
      if (rpcError) {
        console.error('Error taking down listing:', rpcError)
        addToast('Failed to take down the listing.', 'error')
        return
      }
      addToast('Listing taken down.', 'success')
      setTakedownTarget(null)
    } finally {
      setChannelActionPending(false)
    }
  }

  const handleRestoreListing = async (channelId: string) => {
    if (channelActionPending) return
    setChannelActionPending(true)
    try {
      const rpcError = await restoreChannelListing(channelId)
      if (rpcError) {
        console.error('Error restoring listing:', rpcError)
        addToast('Failed to restore the listing.', 'error')
        return
      }
      addToast('Listing restored. The GM can list it again.', 'success')
    } finally {
      setChannelActionPending(false)
    }
  }

  // Suspend the reported user, then mark the report actioned. A resolve
  // failure must not hide the successful suspension, so it only warns.
  const handleSuspendReport = async (report: AdminAbuseReport, reason: string): Promise<boolean> => {
    if (!report.reported_user_id) return false
    const rpcError = await suspendUser(report.reported_user_id, true, reason || 'No reason provided')
    if (rpcError) {
      console.error('Error suspending reported user:', rpcError)
      addToast('Failed to suspend user.', 'error')
      return false
    }
    const resolveError = await resolveReport(report.id, 'resolved')
    if (resolveError) {
      console.error('Error resolving report:', resolveError)
      addToast('User suspended, but the report could not be marked actioned.', 'error')
      return true
    }
    addToast('User suspended and report marked actioned.', 'success')
    return true
  }

  const handleReportStatus = async (report: AdminAbuseReport, status: 'resolved' | 'dismissed') => {
    const rpcError = await resolveReport(report.id, status)
    if (rpcError) {
      console.error('Error updating report:', rpcError)
      addToast('Failed to update report.', 'error')
      return
    }
    addToast(status === 'dismissed' ? 'Report dismissed.' : 'Report marked actioned.', 'success')
  }

  // Load a reported message for inspection. The read is audited server-side.
  const handleViewMessage = async (report: AdminAbuseReport) => {
    if (!report.message_id) return
    setViewMessageLoading(true)
    try {
      const result = await readMessage(report.message_id)
      if (typeof result === 'string') {
        console.error('Error loading reported message:', result)
        addToast('Failed to load the reported message.', 'error')
        return
      }
      if (!result) {
        addToast('The reported message no longer exists.', 'error')
        return
      }
      setViewedMessage(result)
    } catch (err) {
      console.error('Error loading reported message:', err)
      addToast('Failed to load the reported message.', 'error')
    } finally {
      setViewMessageLoading(false)
    }
  }

  // Copy the opted-in email list (newline-joined) onto the clipboard. The
  // clipboard write itself lives in lib/clipboard.
  const handleCopyOptedInEmails = async () => {
    const text = optedInEmails.map(email => email.replace(/[\r\n]+/g, '')).join('\n')
    if (!text) return
    try {
      await copyToClipboard(text)
      addToast(`Copied ${optedInEmails.length} opted-in emails.`, 'success')
    } catch (err) {
      console.error('Failed to copy opted-in emails:', err)
      addToast('Failed to copy opted-in emails.', 'error')
    }
  }

  // Opt-in email export (#466): copy each consenting user's address onto the
  // clipboard for bulk sending. Only users with both an opt-in flag AND an
  // address qualify.
  const optedInEmails = users
    .filter(u => u.email_opt_in && u.email)
    .map(u => u.email as string)
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  const query = search.trim().toLowerCase()
  const filteredUsers = userSort.sorted.filter(u => {
    if (filter !== 'all' && userStatus(u) !== filter) return false
    if (!query) return true
    return (
      (u.display_name?.toLowerCase().includes(query) ?? false) ||
      (u.email?.toLowerCase().includes(query) ?? false)
    )
  })

  const filterOptions: { id: UserFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'active', label: 'Active' },
    { id: 'inactive', label: 'Inactive' },
    { id: 'suspended', label: 'Suspended' },
  ]

  const visibleChannels = channelSort.sorted.filter(c => {
    if (activeOnly && !isActiveChannel(c)) return false
    if (channelListingFilter === 'listed') return c.join_mode === 'approval'
    if (channelListingFilter === 'private') return c.join_mode !== 'approval'
    return true
  })
  const activeCount = channels.filter(isActiveChannel).length
  const listedCount = channels.filter(c => c.join_mode === 'approval').length
  const channelFilterOptions: { id: ChannelListingFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'listed', label: 'Listed' },
    { id: 'private', label: 'Private' },
  ]

  // A failed admin-data load must not take the console's independently loaded
  // tabs down with it: Archived and Settings keep rendering, while the tabs
  // that read this data show the error and its Retry instead.
  const dataBlocked = Boolean(error) && tab !== 'archived' && tab !== 'settings'

  // Automatic activation, matching ChannelSettings: arrows move focus and
  // selection together. Strip-only (the Active Channels card and the URL mirror
  // keep calling setTab directly) so neither steals focus into the tabs.
  const selectTab = (id: Tab) => {
    setTab(id)
    tabListRef.current?.querySelector<HTMLElement>(`[data-admin-tab="${id}"]`)?.focus()
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    // From the focused tab, not `tab`: the URL mirror can move the selection
    // while focus stays on the tab the user is on (Back after a tab click).
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
    const current = tabs.findIndex(t => t === document.activeElement)
    if (current === -1) return
    const next = e.key === 'ArrowRight' ? (current + 1) % tabs.length
      : e.key === 'ArrowLeft' ? (current - 1 + tabs.length) % tabs.length
      : e.key === 'Home' ? 0 : tabs.length - 1
    selectTab(ADMIN_TABS[next].id)
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto w-full max-w-7xl mx-auto py-8 px-4 md:px-6 lg:px-8">
      <h2 className="text-2xl font-bold text-surface-900 dark:text-surface-100 mb-6">Server Admin</h2>

      {!loading && !settingsLoading && !imageSettingsLoading && !error && (
        <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="overflow-hidden rounded-lg bg-white dark:bg-surface-800 shadow px-4 py-5 sm:p-6">
            <dt className="truncate text-sm font-medium text-surface-500 dark:text-surface-400">Total Users</dt>
            <dd className="mt-1 flex items-baseline justify-between md:block lg:flex">
              <div className="flex items-baseline text-2xl font-semibold text-surface-900 dark:text-surface-100">
                {users.length}
              </div>
              <div className="inline-flex items-baseline rounded-full px-2.5 py-0.5 text-sm font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 md:mt-2 lg:mt-0">
                +{newUsers} this week
              </div>
            </dd>
          </div>
          <div className="overflow-hidden rounded-lg bg-white dark:bg-surface-800 shadow px-4 py-5 sm:p-6">
            <dt className="truncate text-sm font-medium text-surface-500 dark:text-surface-400">Total Channels</dt>
            <dd className="mt-1 flex items-baseline justify-between md:block lg:flex">
              <div className="flex items-baseline text-2xl font-semibold text-surface-900 dark:text-surface-100">
                {channels.length}
              </div>
              <div className="inline-flex items-baseline rounded-full px-2.5 py-0.5 text-sm font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 md:mt-2 lg:mt-0">
                +{newChannels} this week
              </div>
            </dd>
            {/* #674: the listed/private split, so the console shows how much of
                the directory is public without opening the channels tab. */}
            <dd className="mt-1 text-xs text-surface-500 dark:text-surface-400">
              {listedCount} listed · {channels.length - listedCount} private
            </dd>
          </div>
          <div className="overflow-hidden rounded-lg bg-white dark:bg-surface-800 shadow px-4 py-5 sm:p-6">
            <dt className="truncate text-sm font-medium text-surface-500 dark:text-surface-400">Image Storage</dt>
            <dd className="mt-1 flex items-baseline justify-between md:block lg:flex">
              <div className="flex items-baseline text-2xl font-semibold text-surface-900 dark:text-surface-100">
                {formatBytes(storageBytes)}
              </div>
              <div className="inline-flex items-baseline rounded-full px-2.5 py-0.5 text-sm font-medium bg-surface-100 text-surface-800 dark:bg-surface-700 dark:text-surface-300 md:mt-2 lg:mt-0">
                public bucket
              </div>
            </dd>
          </div>
          <button
            type="button"
            onClick={() => { setTab('channels'); setActiveOnly(prev => !prev) }}
            aria-pressed={activeOnly}
            aria-label={`Active Channels: ${activeCount}. Show channels active in the last 14 days`}
            className="overflow-hidden rounded-lg bg-white dark:bg-surface-800 shadow px-4 py-5 sm:p-6 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <dt className="truncate text-sm font-medium text-surface-500 dark:text-surface-400">Active Channels</dt>
            <dd className="mt-1 flex items-baseline justify-between md:block lg:flex">
              <div className="flex items-baseline text-2xl font-semibold text-surface-900 dark:text-surface-100">
                {activeCount}
              </div>
              <div className="inline-flex items-baseline rounded-full px-2.5 py-0.5 text-sm font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 md:mt-2 lg:mt-0">
                2+ posters · 15+ posts in 14 days
              </div>
            </dd>
          </button>
        </div>
      )}

      <div className="mb-6 border-b border-surface-200 dark:border-surface-700">
        <nav aria-label="Admin sections">
          {/* No aria-controls: panels mount only for the selected tab (and not
              at all while loading or errored), so the reference would point at
              nothing. Each panel names itself from its tab instead. */}
          <div
            ref={tabListRef}
            role="tablist"
            tabIndex={-1}
            onKeyDown={handleTabKeyDown}
            className="-mb-px flex space-x-6"
          >
            {ADMIN_TABS.map(t => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`admin-tab-${t.id}`}
                aria-selected={tab === t.id}
                tabIndex={tab === t.id ? 0 : -1}
                data-admin-tab={t.id}
                onClick={() => selectTab(t.id)}
                className={`inline-flex py-2 px-1 text-sm font-medium border-b-2 transition-colors ${
                  tab === t.id
                    ? 'border-primary-500 dark:border-primary-400 text-primary-600 dark:text-primary-400'
                    : 'border-transparent text-surface-500 hover:text-surface-700 hover:border-surface-300 dark:text-surface-400 dark:hover:text-surface-300 dark:hover:border-surface-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      </div>

      {loading || settingsLoading || imageSettingsLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 dark:border-primary-500"></div>
        </div>
      ) : dataBlocked ? (
        <div className="bg-white dark:bg-surface-800 shadow rounded-md p-6 text-center" role="alert">
          <p className="text-sm text-red-700 dark:text-red-300 mb-4">{error}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex min-h-11 items-center px-3 py-2 border border-surface-300 dark:border-surface-600 shadow-sm text-sm font-medium rounded-md text-surface-700 dark:text-surface-300 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {tab === 'users' && (
            <div id="admin-panel-users" role="tabpanel" aria-labelledby="admin-tab-users">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <label htmlFor="user-search" className="sr-only">Search users</label>
                <input
                  id="user-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or email…"
                  className="w-full sm:w-72 bg-white dark:bg-surface-800 rounded-md border-surface-300 dark:border-surface-600 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1" role="group" aria-label="Filter users by status">
                  {filterOptions.map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      aria-pressed={filter === f.id}
                      className={`inline-flex min-h-11 items-center justify-center px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                        filter === f.id
                          ? 'bg-primary-600 text-white'
                          : 'text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyOptedInEmails}
                    disabled={optedInEmails.length === 0}
                    title={optedInEmails.length === 0
                      ? 'No users have opted in to email updates yet.'
                      : 'Copy the email addresses of users who opted in, one per line.'}
                    aria-label="Copy opted-in emails"
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 py-1.5 px-3 text-sm font-medium text-surface-700 dark:text-surface-300 shadow-sm hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Copy opted-in emails
                  </button>
                </div>
              </div>

              <div className="bg-white dark:bg-surface-800 shadow overflow-hidden rounded-md">
                {filteredUsers.length === 0 ? (
                  <div className="p-6 text-center text-surface-500 dark:text-surface-400 text-sm">
                    {users.length === 0 ? 'No users found.' : 'No users match your search.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-surface-200 dark:divide-surface-700">
                      <thead className="bg-surface-50 dark:bg-surface-900">
                        <tr>
                          <SortHeader label="Name" sortKey="display_name" activeKey={userSort.sortKey} sortDir={userSort.sortDir} onSort={userSort.handleSort} />
                          <SortHeader label="Channels" sortKey="channel_count" activeKey={userSort.sortKey} sortDir={userSort.sortDir} onSort={userSort.handleSort} />
                          <SortHeader label="Joined" sortKey="created_at" activeKey={userSort.sortKey} sortDir={userSort.sortDir} onSort={userSort.handleSort} />
                        </tr>
                      </thead>
                      <tbody className="bg-white dark:bg-surface-800 divide-y divide-surface-200 dark:divide-surface-700">
                        {filteredUsers.map(user => (
                          <tr
                            key={user.id}
                            className={`${user.is_suspended ? "opacity-75 bg-red-50 dark:bg-red-900/10" : "hover:bg-surface-50 dark:hover:bg-surface-700/40"}`}
                          >
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-900 dark:text-surface-100">
                              <button
                                type="button"
                                onClick={() => setDetailUser(user)}
                                className="inline-flex items-center gap-2 text-left hover:underline focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500 rounded cursor-pointer"
                              >
                                <span>{user.display_name || user.email || 'Unknown'}</span>
                                {user.is_suspended && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200">
                                    Suspended
                                  </span>
                                )}
                                {user.server_admin && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary-100 dark:bg-primary-900 text-primary-800 dark:text-primary-200">
                                    Admin
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">{user.channel_count}</td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                              {new Date(user.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'channels' && (
            <div id="admin-panel-channels" role="tabpanel" aria-labelledby="admin-tab-channels">
              {activeOnly && (
                <div className="mb-4 flex items-center gap-2">
                  <span className="text-sm text-surface-600 dark:text-surface-300">Showing active channels only</span>
                  <button
                    type="button"
                    onClick={() => setActiveOnly(false)}
                    className="inline-flex min-h-11 items-center px-3 py-1.5 rounded-md text-sm font-medium text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    Show all
                  </button>
                </div>
              )}
              {/* #674: mirrors the users-tab status filter. */}
              <div className="mb-4 flex items-center gap-1" role="group" aria-label="Filter channels by listing">
                {channelFilterOptions.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setChannelListingFilter(f.id)}
                    aria-pressed={channelListingFilter === f.id}
                    className={`inline-flex min-h-11 items-center justify-center px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      channelListingFilter === f.id
                        ? 'bg-primary-600 text-white'
                        : 'text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            <div className="bg-white dark:bg-surface-800 shadow overflow-hidden rounded-md">
              {channels.length === 0 ? (
                <div className="p-6 text-center text-surface-500 dark:text-surface-400 text-sm">No channels found.</div>
              ) : visibleChannels.length === 0 ? (
                <div className="p-6 text-center text-surface-500 dark:text-surface-400 text-sm">No channels match the current filter.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-surface-200 dark:divide-surface-700">
                    <thead className="bg-surface-50 dark:bg-surface-900">
                      <tr>
                        <SortHeader label="Name" sortKey="name" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <SortHeader label="System" sortKey="game_system" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <SortHeader label="GM" sortKey="gm_display_name" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <SortHeader label="Members" sortKey="member_count" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <SortHeader label="Listing" sortKey="join_mode" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Pending</th>
                        <SortHeader label="Created" sortKey="created_at" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                        <SortHeader label="Last Active" sortKey="last_message_at" activeKey={channelSort.sortKey} sortDir={channelSort.sortDir} onSort={channelSort.handleSort} />
                      </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-surface-800 divide-y divide-surface-200 dark:divide-surface-700">
                      {visibleChannels.map(channel => (
                        <tr key={channel.id}>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-900 dark:text-surface-100"><Link to={`/admin/channels/${channel.id}`} state={{ adminSearch: location.search }} aria-label={`Open ${channel.name} read-only`} className="text-primary-600 dark:text-primary-400 hover:underline">{channel.name}</Link></td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">{gameSystemLabelOrRaw(channel.game_system)}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {channel.gm_id === null ? (
                              <span className="inline-flex items-center gap-2">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300">
                                  Orphaned
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setClaimTarget({ id: channel.id, name: channel.name })}
                                  className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 shadow-sm text-xs font-medium rounded-md text-surface-700 dark:text-surface-300 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                                >
                                  Claim
                                </button>
                              </span>
                            ) : (
                              channel.gm_display_name || '—'
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">{channel.member_count}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            <div className="flex items-center gap-2">
                              <ListingBadge channel={channel} />
                              {channel.join_mode === 'approval' && (
                                <button
                                  type="button"
                                  onClick={() => setTakedownTarget({ id: channel.id, name: channel.name })}
                                  disabled={channelActionPending}
                                  className="inline-flex min-h-11 items-center px-2 py-1 border border-transparent rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50"
                                >
                                  Take down
                                </button>
                              )}
                              {channel.listing_takedown_at && (
                                <button
                                  type="button"
                                  onClick={() => { void handleRestoreListing(channel.id) }}
                                  disabled={channelActionPending}
                                  className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 rounded-md bg-white dark:bg-surface-800 text-xs font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
                                >
                                  Restore
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {channel.pending_request_count > 0 ? channel.pending_request_count : '—'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {new Date(channel.created_at).toLocaleString()}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {channel.last_message_at ? new Date(channel.last_message_at).toLocaleString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            </div>
          )}

          {/* Issue #611: archived-channels support list. Display-only (restore
          stays GM-only), so channel names are plain text, not links: the
          read-only channel view resolves through admin_list_channels, which
          excludes archived channels. Own loading/error states so a failed
          sub-request degrades this tab only, never the whole console. */}
          {tab === 'archived' && (
            <div id="admin-panel-archived" role="tabpanel" aria-labelledby="admin-tab-archived" tabIndex={0} className="bg-white dark:bg-surface-800 shadow overflow-hidden rounded-md">
              {archivedLoading ? (
                <div className="flex justify-center items-center h-64">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 dark:border-primary-500"></div>
                </div>
              ) : archivedError ? (
                <div className="p-6 text-center">
                  <p className="text-sm text-red-700 dark:text-red-300 mb-4">{archivedError}</p>
                  <button
                    type="button"
                    onClick={() => refetchArchived()}
                    className="inline-flex min-h-11 items-center px-3 py-2 border border-surface-300 dark:border-surface-600 shadow-sm text-sm font-medium rounded-md text-surface-700 dark:text-surface-300 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                  >
                    Retry
                  </button>
                </div>
              ) : archivedSort.sorted.length === 0 ? (
                <div className="p-6 text-center text-surface-500 dark:text-surface-400 text-sm">No archived channels.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-surface-200 dark:divide-surface-700">
                    <thead className="bg-surface-50 dark:bg-surface-900">
                      <tr>
                        <SortHeader label="Name" sortKey="name" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                        <SortHeader label="System" sortKey="game_system" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                        <SortHeader label="GM" sortKey="gm_display_name" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                        <SortHeader label="Players" sortKey="member_count" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                        <SortHeader label="Created" sortKey="created_at" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                        <SortHeader label="Last Active" sortKey="last_message_at" activeKey={archivedSort.sortKey} sortDir={archivedSort.sortDir} onSort={archivedSort.handleSort} />
                      </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-surface-800 divide-y divide-surface-200 dark:divide-surface-700">
                      {archivedSort.sorted.map(channel => (
                        <tr key={channel.id}>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-900 dark:text-surface-100">{channel.name}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">{gameSystemLabelOrRaw(channel.game_system)}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {channel.gm_id === null ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300">
                                Orphaned
                              </span>
                            ) : (
                              <span className="block">
                                <span className="block text-surface-900 dark:text-surface-100">{channel.gm_display_name || '—'}</span>
                                {channel.gm_email && (
                                  <span className="block text-xs">{channel.gm_email}</span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-sm text-surface-500 dark:text-surface-400 max-w-xs">
                            {channel.player_characters.length === 0 ? (
                              '—'
                            ) : (
                              <span title={channel.player_characters.join(', ')} className="block truncate">
                                {channel.player_characters.join(', ')}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {new Date(channel.created_at).toLocaleString()}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {channel.last_message_at ? new Date(channel.last_message_at).toLocaleString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div id="admin-panel-reports" role="tabpanel" aria-labelledby="admin-tab-reports" tabIndex={0} className="bg-white dark:bg-surface-800 shadow overflow-hidden rounded-md">
              {reports.length === 0 ? (
                <div className="p-6 text-center text-surface-500 dark:text-surface-400 text-sm">No abuse reports yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-surface-200 dark:divide-surface-700">
                    <thead className="bg-surface-50 dark:bg-surface-900">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Reporter</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Type</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Reported user</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Reason</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Status</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Date</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-surface-800 divide-y divide-surface-200 dark:divide-surface-700">
                      {reports.map(report => (
                        <tr key={report.id}>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-900 dark:text-surface-100">{report.reporter_display_name || '—'}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            {/* #674: a listing report has no message; its channel is
                                the subject, so it gets the channel actions. */}
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${report.message_id ? 'bg-surface-100 text-surface-600 dark:bg-surface-700 dark:text-surface-300' : 'bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300'}`}>
                              {report.message_id ? 'Message' : 'Listing'}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-900 dark:text-surface-100">{report.reported_display_name || '—'}</td>
                          <td className="px-6 py-4 text-sm text-surface-500 dark:text-surface-400 max-w-md whitespace-pre-wrap break-words">{report.reason}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${REPORT_STATUS_CLASSES[report.status] ?? REPORT_STATUS_CLASSES.dismissed}`}>
                              {reportStatusLabel(report.status)}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-surface-500 dark:text-surface-400">
                            {new Date(report.created_at).toLocaleString()}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            <div className="flex items-center gap-2">
                              {report.message_id ? (
                                <button
                                  type="button"
                                  onClick={() => { void handleViewMessage(report) }}
                                  disabled={viewMessageLoading}
                                  className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 rounded-md bg-white dark:bg-surface-800 text-xs font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  View message
                                </button>
                              ) : report.channel_id ? (
                                <>
                                  <Link
                                    to={`/admin/channels/${report.channel_id}`}
                                    state={{ adminSearch: location.search }}
                                    className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 rounded-md bg-white dark:bg-surface-800 text-xs font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                                  >
                                    View channel
                                  </Link>
                                  {/* Only offered while the listing is actually up:
                                      taking down a private channel is a no-op the
                                      RPC would report as success. */}
                                  {report.status === 'pending' && channels.find(c => c.id === report.channel_id)?.join_mode === 'approval' && (
                                    <button
                                      type="button"
                                      onClick={() => setTakedownTarget({ id: report.channel_id as string, name: report.channel_name || 'this listing' })}
                                      disabled={channelActionPending}
                                      className="inline-flex min-h-11 items-center px-2 py-1 border border-transparent rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50"
                                    >
                                      Take down
                                    </button>
                                  )}
                                </>
                              ) : (
                                <span className="text-xs text-surface-400 dark:text-surface-400">No target</span>
                              )}
                              {report.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSuspendReport(report)}
                                    disabled={!report.reported_user_id}
                                    title={report.reported_user_id ? undefined : 'No user to suspend for this report.'}
                                    className="inline-flex min-h-11 items-center px-2 py-1 border border-transparent rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Suspend
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReportAction({ report, status: 'resolved' })}
                                    className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 rounded-md bg-white dark:bg-surface-800 text-xs font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                                  >
                                    Resolve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReportAction({ report, status: 'dismissed' })}
                                    className="inline-flex min-h-11 items-center px-2 py-1 border border-surface-300 dark:border-surface-600 rounded-md bg-white dark:bg-surface-800 text-xs font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                                  >
                                    Dismiss
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div id="admin-panel-settings" role="tabpanel" aria-labelledby="admin-tab-settings" className="max-w-md bg-white dark:bg-surface-800 shadow rounded-md p-6">
              <label htmlFor="maxChannels" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                Maximum Channels per user
              </label>
              <input
                type="number"
                id="maxChannels"
                min={10}
                value={channelLimit}
                onChange={(e) => { setChannelLimit(e.target.value); setLimitError(null) }}
                aria-invalid={limitError ? true : undefined}
                aria-describedby={limitError ? 'max-channels-error' : undefined}
                className="bg-white dark:bg-surface-800 mt-1 block w-full rounded-md border-surface-300 dark:border-surface-600 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              />
              {limitError && <p id="max-channels-error" role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{limitError}</p>}
              <p className="mt-2 text-xs text-surface-500 dark:text-surface-400">
                Cannot be less than 10. Users already over the limit keep their existing channels.
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveLimit}
                  disabled={isSaving}
                  className="inline-flex justify-center rounded-md border border-transparent bg-primary-600 py-2 px-4 text-sm font-medium text-white shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 transition-colors"
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-surface-200 dark:border-surface-700">
                <h3 className="text-sm font-medium text-surface-900 dark:text-surface-100">Image Uploads</h3>
                <div className="mt-3">
                  <label htmlFor="imageUploadEnabled" className="flex items-center justify-between gap-4">
                    <span className="text-sm text-surface-700 dark:text-surface-300">Allow image uploads (channel avatars)</span>
                    <input
                      type="checkbox"
                      id="imageUploadEnabled"
                      checked={imageUploadEnabled}
                      onChange={(e) => setImageUploadEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-surface-300 dark:border-surface-600 text-primary-600 dark:text-primary-400 focus:ring-primary-500"
                    />
                  </label>
                  <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                    Off by default to keep the server at near-zero cost. Uploads are resized client-side and capped by the max size below.
                  </p>
                </div>
                <div className="mt-4">
                  <label htmlFor="imageMaxSize" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Maximum image size (MB)</label>
                  <input
                    type="number"
                    id="imageMaxSize"
                    min={1}
                    max={50}
                    value={imageMaxSize}
                    onChange={(e) => { setImageMaxSize(e.target.value); setImageSizeError(null) }}
                    aria-invalid={imageSizeError ? true : undefined}
                    aria-describedby={imageSizeError ? 'image-max-size-error' : undefined}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full rounded-md border-surface-300 dark:border-surface-600 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                  />
                  {imageSizeError && <p id="image-max-size-error" role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{imageSizeError}</p>}
                  <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">Between 1 and 50 MB.</p>
                </div>
                <div className="mt-4">
                  <label htmlFor="imageRetention" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Auto-delete images older than (days)</label>
                  <input
                    type="number"
                    id="imageRetention"
                    min={0}
                    max={365}
                    value={imageRetention}
                    onChange={(e) => { setImageRetention(e.target.value); setRetentionError(null) }}
                    aria-invalid={retentionError ? true : undefined}
                    aria-describedby={retentionError ? 'image-retention-error' : undefined}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full rounded-md border-surface-300 dark:border-surface-600 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                  />
                  {retentionError && <p id="image-retention-error" role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{retentionError}</p>}
                  <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">0 keeps images forever. A daily cleanup function deletes older images.</p>
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveImageSettings}
                    disabled={isSavingImages}
                    className="inline-flex justify-center rounded-md border border-transparent bg-primary-600 py-2 px-4 text-sm font-medium text-white shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 transition-colors"
                  >
                    {isSavingImages ? 'Saving...' : 'Save Image Settings'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {detailUser && (
        <UserDetailModal
          user={detailUser}
          onClose={() => setDetailUser(null)}
          onSuspend={handleSuspend}
          getUserHistory={getUserHistory}
          listUserMessages={listUserMessages}
        />
      )}

      {suspendReport && (
        <TextPromptSheet
          title={`Suspend ${suspendReport.reported_display_name || 'this user'}?`}
          label="Reason"
          placeholder="Reason (optional)"
          maxLength={MAX_ADMIN_SUSPEND_REASON_LENGTH}
          confirmLabel="Suspend"
          onConfirm={(reason) => {
            void handleSuspendReport(suspendReport, reason).then(ok => {
              if (ok) setSuspendReport(null)
            })
          }}
          onClose={() => setSuspendReport(null)}
        />
      )}

      {takedownTarget && (
        <TextPromptSheet
          title={`Take down ${takedownTarget.name}?`}
          label="Why is this listing being removed?"
          placeholder="Reason"
          maxLength={MAX_ADMIN_SUSPEND_REASON_LENGTH}
          confirmLabel="Take down listing"
          pending={channelActionPending}
          onConfirm={(reason) => { void handleTakedown(reason) }}
          onClose={() => setTakedownTarget(null)}
        />
      )}

      {claimTarget && (
        <ConfirmDialog
          title="Claim this channel?"
          description={`You become the GM of ${claimTarget.name} and can invite and manage players from the app. This can't be undone from the console.`}
          confirmLabel="Claim channel"
          onConfirm={() => {
            setClaimTarget(null)
            void handleClaimChannel(claimTarget.id)
          }}
          onClose={() => setClaimTarget(null)}
        />
      )}

      {reportAction && (
        <ConfirmDialog
          title={reportAction.status === 'resolved' ? 'Mark this report actioned?' : 'Dismiss this report?'}
          description={reportAction.status === 'resolved'
            ? 'The report closes as Actioned. Suspending the user or taking the listing down stays a separate action.'
            : 'The report closes as Dismissed and stays in the list for reference. Nothing is removed.'}
          confirmLabel={reportAction.status === 'resolved' ? 'Resolve report' : 'Dismiss report'}
          onConfirm={() => {
            setReportAction(null)
            void handleReportStatus(reportAction.report, reportAction.status)
          }}
          onClose={() => setReportAction(null)}
        />
      )}

      {viewedMessage && (
        <BottomSheet title="Reported message" onClose={() => setViewedMessage(null)}>
          <div className="space-y-3">
            <p className="text-xs text-surface-500 dark:text-surface-400">
              {viewedMessage.sender_display_name || 'Unknown sender'}
              {viewedMessage.channel_name ? ` · ${viewedMessage.channel_name}` : ''}
              {' · '}
              {new Date(viewedMessage.created_at).toLocaleString()}
              {viewedMessage.is_deleted ? ' · deleted' : ''}
            </p>
            <p className="text-sm text-surface-900 dark:text-surface-100 whitespace-pre-wrap break-words">
              {viewedMessage.content}
            </p>
          </div>
        </BottomSheet>
      )}
    </div>
  )
}
