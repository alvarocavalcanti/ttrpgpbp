import { useParams, Navigate, Link, useNavigate } from 'react-router-dom'
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useChannel } from './useChannel'
import { ChannelSettings } from './ChannelSettings'
import { ChannelStatusBar } from './ChannelStatusBar'
import { MemberList } from './MemberList'
import { useMessages } from '../chat/useMessages'
import { MessageList } from '../chat/MessageList'
import { useMessageFavorites } from '../chat/useMessageFavorites'
import { useMarkMessageUnread } from '../chat/useMarkMessageUnread'
import { MessageComposer, type MessageComposerHandle, type ReplyTarget } from '../chat/MessageComposer'
import { SubChannelTabs } from './SubChannelTabs'
import { CreateRoomModal } from './CreateRoomModal'
import { ManageSubChannelsModal } from './ManageSubChannelsModal'
import { useSubChannels } from './useSubChannels'
import { usePendingJoinRequests } from './usePendingJoinRequests'
import { useSubChannelUnread } from './useSubChannelUnread'
import { ChannelMediaPanel } from './ChannelMediaPanel'
import { mediaRoomIdsFor } from '../../hooks/useChannelMedia'
import type { ChatMessage, Member } from '../chat/types'
import { useAuth } from '../auth/useAuth'
import { SignedImg } from '../../components/SignedImg'
import { ConnectionStatus } from '../../components/ConnectionStatus'
import { usePushNotifications } from '../notifications/usePushNotifications'
import { notifyChannelRead, refreshAppBadge } from '../../lib/channelRead'
import { trackEvent } from '../../lib/analytics'
import { channelRoomPath } from '../../lib/publicRoutes'
import { channelTimestamp } from './lobbyFormat'
import { isOfflineNow } from '../../lib/realtime'

import { RollHistoryModal } from '../dice/RollHistoryModal'
import { DiceRollerFab } from '../dice/DiceRollerFab'
import { SearchModal } from '../search/SearchModal'
import { ChannelNotificationSettingsModal } from '../notifications/ChannelNotificationSettingsModal'
import { useChannelNpcs } from './useChannelNpcs'
import { NpcManagementModal } from './NpcManagementModal'
import { ActivePlayerModal } from './ActivePlayerModal'
import { SafetyToolsModal } from './SafetyToolsModal'
import { CampaignNotesModal } from './CampaignNotesModal'
import type { NoteScope } from '../validation/rowSchemas'
import { useSafetyCardEvents } from './useSafetyCardEvents'
import { ChannelHelpModal } from '../help/ChannelHelpModal'
import { useToast } from '../../contexts/ToastContext'
import { useReportMessage } from './useReportMessage'
import { useEdgeSwipe } from '../../hooks/useEdgeSwipe'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useMediaQuery } from '../../hooks/useMediaQuery'

// Shared styling for the sidebar menu rows (Map, Rolls, Search, Notifications,
// Resources, Safety Tools, Media, Help, Notes, GM Resources, NPCs, Active
// Player, Settings).
const SIDEBAR_MENU_ITEM =
  'block w-full text-left px-4 py-2.5 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 transition-colors'

// Skeleton bubbles while a timeline is still loading. Shared by the first-paint
// shell and the in-timeline room switch so a room switch never blanks the
// channel chrome (#765).
function MessageSkeletons() {
  return (
    <div data-testid="message-skeletons" aria-hidden="true" className="flex-1 overflow-y-auto p-4 space-y-4">
      {[0, 1, 2].map(i => (
        <div key={i} className="flex space-x-3">
          <div className="h-8 w-8 rounded-full bg-surface-200 dark:bg-surface-700 animate-pulse flex-shrink-0" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="h-3 w-24 rounded bg-surface-200 dark:bg-surface-700 animate-pulse" />
            <div className="h-3 w-2/3 rounded bg-surface-200 dark:bg-surface-700 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ChannelView() {
  const { id, subId } = useParams<{ id: string; subId?: string }>()
  const navigate = useNavigate()
  const { addToast } = useToast()
  const { user } = useAuth()
  const { preferences } = usePushNotifications()

  // Dismiss the channel's system notifications once per visit, and keep the
  // launcher badge in sync with the total unread. A later non-live read (the
  // tab came back after a gap) refreshes the badge; live message reads don't
  // change the total, so they skip the extra fetch (#502). Keyed by channel AND
  // room: opening a room must dismiss that room's notifications and refresh the
  // launcher count (each room carries its own unread now), not the channel's.
  const readHandledRef = useRef<string | null>(null)
  const handleChannelRead = useCallback((live?: boolean) => {
    if (!id || !user?.id) return
    const badgeEnabled = preferences?.badge_enabled !== false
    const visitKey = `${id}:${subId ?? 'main'}`
    if (readHandledRef.current !== visitKey) {
      readHandledRef.current = visitKey
      void notifyChannelRead(id, user.id, badgeEnabled, subId ?? null)
      return
    }
    if (!live) void refreshAppBadge(user.id, badgeEnabled)
  }, [id, subId, user?.id, preferences?.badge_enabled])

  // History-first read-mark (#412). The ref is the call-time gate handed to
  // useChannel (stable identity, so the realtime INSERT closure always reads
  // fresh state); the state exists so history loading can re-trigger the
  // deferred read-mark below. A failed messages fetch keeps the gate closed:
  // the channel must not be marked read for posts the player never saw.
  const messagesLoadedRef = useRef(false)
  const [messagesLoaded, setMessagesLoaded] = useState(false)
  const handleMessagesLoaded = useCallback(() => {
    if (messagesLoadedRef.current) return
    messagesLoadedRef.current = true
    setMessagesLoaded(true)
  }, [])
  // #806: "mark as unread" rewinds this surface's server read mark, so the
  // client must stop advancing it for the rest of the visit — the live INSERT
  // listener and every visibility return would otherwise move it back to now()
  // and erase the rewind. Keyed by surface (`channel:room`) so switching rooms
  // lifts the hold on its own, with no effect and no extra render.
  const surfaceKey = `${id ?? ''}:${subId ?? 'main'}`
  const surfaceKeyRef = useRef(surfaceKey)
  surfaceKeyRef.current = surfaceKey
  const unreadHoldRef = useRef<string | null>(null)
  // The hold belongs to the visit that set it: once the viewer moves to another
  // surface, coming back must read normally again.
  if (unreadHoldRef.current !== null && unreadHoldRef.current !== surfaceKey) unreadHoldRef.current = null
  const canMarkRead = useCallback(() => messagesLoadedRef.current && unreadHoldRef.current !== surfaceKeyRef.current, [])
  // Switching channels or rooms re-gates: the new room's history must load
  // before its read mark advances.
  useEffect(() => {
    messagesLoadedRef.current = false
    setMessagesLoaded(false)
  }, [id, subId])

  const { channel, members, loading: channelLoading, error, isGM, myMemberInfo, lastReadAt, boundaryRevision, markRead, waitForReads: waitForMainReads, refetch, refreshMembers, gmOnlyResourcesUrl, hasPassword } = useChannel(id, handleChannelRead, canMarkRead, !subId)
  const { messages, reactions, loading: messagesLoading, error: messagesError, hasMore, loadingOlder, loadOlder, sendMessage, editMessage, deleteMessage, sendDiceRoll, toggleReaction, retryMessage, removePendingMessage, refresh: refreshMessages, retrying: messagesRetrying, jumpToMessage, stale: messagesStale, cachedAt: messagesCachedAt, loadedScope = surfaceKey } = useMessages(id, subId ?? null, handleMessagesLoaded)
  const { npcs, refetch: refetchNpcs } = useChannelNpcs(id)
  const { alertActive, alertCount, catchUpError, retryCatchUp, dismissAlert, triggerXCard } = useSafetyCardEvents(id, isGM)
  const { favoriteIds, favoriteMessages, toggleFavorite, patchFavoriteMessage, loading: favoritesLoading, error: favoritesError, refetch: refetchFavorites } = useMessageFavorites(id, true, subId ?? null)
  const { subChannels, archivedRooms, roomMembers, loading: roomsLoading, error: roomsError, confirmed: roomsConfirmed, confirmations: roomsConfirmations, create: createRoom, rename: renameRoom, setArchived: setRoomArchived, setCapabilities: setRoomCapabilities, setVisibility: setRoomVisibility, addMember: addRoomMember, removeMember: removeRoomMember, remove: removeRoom, patchRoomStatus, refetch: refetchRooms } = useSubChannels(id)
  // Pending applications (#674): the GM Tools badge below, and the queue inside
  // ChannelSettings. Both are GM-only, so a non-GM never spends a query on it
  // (the hook skips a falsy channel id).
  const { requests: pendingJoinRequests, refetch: refetchJoinRequests } = usePendingJoinRequests(isGM ? id : undefined)
  const { counts: roomUnread, markRoomRead, markMainRead, refetch: refetchRoomUnread, waitForReads: waitForRoomReads } = useSubChannelUnread(id, subId ?? null, canMarkRead)
  const [showManageRooms, setShowManageRooms] = useState(false)
  // Create is its own dialog (#774): the Add room button opens this, the gear opens the
  // manager, and the manager no longer creates.
  const [showCreateRoom, setShowCreateRoom] = useState(false)
  // Active room and its capability flags (#621 Phase 2). Main (no room) and an
  // unknown room allow everything.
  const activeRoom = subChannels.find(r => r.id === subId) ?? archivedRooms.find(r => r.id === subId)
  const activeRoomName = activeRoom?.name ?? 'this room'
  const activeVisibility = activeRoom?.visibility ?? 'all'
  const activeCapabilities = {
    allow_dice: activeRoom?.allow_dice ?? true,
    allow_scenes: activeRoom?.allow_scenes ?? true,
    allow_npc: activeRoom?.allow_npc ?? true,
    allow_whispers: activeRoom?.allow_whispers ?? true,
  }
  // Images the media browser may offer: channel-wide ones (Main and rooms
  // visible to everyone) plus the room being viewed, so every listed picture is
  // readable by this room's audience when inserted.
  const mediaRoomIds = useMemo(
    () => mediaRoomIdsFor([...subChannels, ...archivedRooms], subId),
    [subChannels, archivedRooms, subId],
  )

  // Players the GM can invite (#621 Phase 3). Shared by the create dialog and
  // the manager so the two can never disagree about who is eligible.
  const inviteCandidates = useMemo(
    () => members
      .filter(m => m.user_id !== channel?.gm_id && !m.is_blocked)
      .map(m => ({ user_id: m.user_id, character_name: m.character_name })),
    [members, channel?.gm_id],
  )
  
  const [showSettings, setShowSettings] = useState(false)
  const [showRollHistory, setShowRollHistory] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [showNotificationSettings, setShowNotificationSettings] = useState(false)
  const [showSafetyTools, setShowSafetyTools] = useState(false)
  const [notesScope, setNotesScope] = useState<NoteScope | null>(null)
  const [showMedia, setShowMedia] = useState(false)
  const [showNpcs, setShowNpcs] = useState(false)
  const [showActivePlayer, setShowActivePlayer] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showMobileSidebar, setShowMobileSidebar] = useState(false)
  // Keyed by channel so switching channels starts on the full timeline again.
  const [favoritesOnlyChannel, setFavoritesOnlyChannel] = useState<string | null>(null)
  const showFavoritesOnly = !!id && favoritesOnlyChannel === id
  // Whispers-only view (#632). One sparse view at a time: turning this on
  // turns Favorites off and vice versa, otherwise the two filters would AND
  // into a nearly empty timeline.
  const [whispersOnlyChannel, setWhispersOnlyChannel] = useState<string | null>(null)
  const showWhispersOnly = !!id && whispersOnlyChannel === id
  // Track how the sidebar is opened/closed (issue #511): usage counts decide
  // later which dismissal methods are worth keeping. Open/close are guarded
  // through a ref mirror (not the state closure) so they keep a stable
  // identity, and event-driven paths can emit an analytics event only on an
  // actual closed<->open transition (#511 review).
  const sidebarOpenRef = useRef(false)
  const openSidebar = useCallback((method: string) => {
    if (sidebarOpenRef.current) return
    setShowMobileSidebar(true)
    trackEvent('menu_open', { menu: 'sidebar', method })
  }, [])
  const closeSidebar = useCallback((method: string) => {
    if (!sidebarOpenRef.current) return
    setShowMobileSidebar(false)
    trackEvent('menu_close', { menu: 'sidebar', method })
  }, [])
  // Right-edge swipe opens/closes the sidebar on touch devices, matching the
  // lobby menu drawer. Desktop keeps the persistent lg: layout.
  useEdgeSwipe({ open: showMobileSidebar, onOpen: () => openSidebar('swipe'), onClose: () => closeSidebar('swipe') })
  // Header X (issue #511); also closes via backdrop tap, edge swipe, the
  // header toggle, or Escape — every method is tracked (#511).
  useEscapeToClose(() => closeSidebar('escape'))
  // Focus containment while the drawer is open (UX-4): the sidebar element is
  // always mounted (translate-x-full when closed), so the trap is gated on
  // the open state instead of conditional rendering. On desktop the sidebar
  // is persistent inline (lg:), not an overlay — disable the trap there so
  // crossing the lg breakpoint with the mobile flag still set cannot trap
  // Tab in the sidebar.
  const sidebarRef = useRef<HTMLDivElement>(null)
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const isMobile = useMediaQuery('(max-width: 640px)')
  useFocusTrap(sidebarRef, showMobileSidebar && !isDesktop)
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null)
  // Which member's character sheet is being edited; shared by MemberList and
  // the chat's check sheet ("Set it in your character sheet" deep link).
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null)
  // Channel Media panel inserts into the composer (GM only); the ref is the
  // single shared panel instance talking to whichever composer is mounted.
  const composerRef = useRef<MessageComposerHandle>(null)

  // A reply target and a search highlight belong to the room they were picked
  // in. Clearing them in an effect would leave one render with the previous
  // room's target exposed; adjusting state during render makes React drop that
  // render and re-render immediately (#765 review).
  const [surfaceKeyState, setSurfaceKeyState] = useState(surfaceKey)
  if (surfaceKeyState !== surfaceKey) {
    setSurfaceKeyState(surfaceKey)
    setReplyTo(null)
    setHighlightMessageId(null)
  }

  // Clear highlight after a few seconds
  useEffect(() => {
    if (highlightMessageId) {
      const timer = setTimeout(() => {
        setHighlightMessageId(null)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [highlightMessageId])

  // Overlay modals open on top of the sidebar; close the mobile sidebar so it
  // doesn't stay open behind them. Only a real mobile-sidebar close is
  // tracked: modals opened from the persistent desktop sidebar emit no event.
  useEffect(() => {
    if ((showSettings || showRollHistory || showSearch || showNotificationSettings || showSafetyTools || showNpcs || showHelp || showActivePlayer || showMedia || notesScope !== null) && sidebarOpenRef.current) {
      setShowMobileSidebar(false)
      trackEvent('menu_close', { menu: 'sidebar', method: 'modal' })
    }
  }, [showMobileSidebar, showSettings, showRollHistory, showSearch, showNotificationSettings, showSafetyTools, showNpcs, showHelp, showActivePlayer, showMedia, notesScope])

  // Ref mirror of the drawer's open flag (see openSidebar/closeSidebar above).
  useEffect(() => {
    sidebarOpenRef.current = showMobileSidebar
  }, [showMobileSidebar])

  // Deferred read-mark (#412): the mount-time markRead in useChannel is gated
  // off until history loads; this fires it once the gate opens (tab visible).
  // Later member refetches re-run it harmlessly — writes are serialized and
  // the persisted value is monotonic.
  useEffect(() => {
    if (!messagesLoaded || !myMemberInfo?.id) return
    if (document.visibilityState !== 'visible') return
    markRead()
    // Per-room read mark (#621): a room is marked read only once its history
    // has loaded, so a failed fetch never clears a dot for unseen posts. Main
    // has no room row — useChannel writes its mark — so only the local dot is
    // cleared. The room read also drops the launcher count now that rooms count
    // toward it, so refresh it afterwards.
    if (subId) {
      void markRoomRead(subId).then(() => {
        if (user?.id) void refreshAppBadge(user.id, preferences?.badge_enabled !== false)
      })
    } else if (canMarkRead()) {
      // History-first: on the first render after a room switch `messagesLoaded`
      // is still the room's value, so the dot may only clear once Main's own
      // history has loaded (#765).
      markMainRead()
    }
  }, [messagesLoaded, myMemberInfo?.id, markRead, subId, markRoomRead, markMainRead, canMarkRead, user?.id, preferences?.badge_enabled])

  // Unknown or deleted room deep link (#621): once the room list has resolved,
  // fall back to Main with a toast instead of a blank timeline. A still-loading
  // or failed room fetch must not redirect — the room may exist. Archived rooms
  // stay readable, so they are not treated as unknown.
  const unknownRoomHandledRef = useRef<string | null>(null)
  // Rooms this client created, with the confirmation count at creation. The
  // list learns about a new room from the realtime echo or the post-create
  // refresh, which can land after the route already points at it; a missing id
  // there is not proof the room is gone (#765).
  const createdRoomIdsRef = useRef<Map<string, number>>(new Map())
  useEffect(() => {
    // An exemption lives only until a room-list fetch that STARTED after the
    // creation confirms (or refutes) it. Dropping it as soon as the id appears
    // would also drop it while the post-create refresh is still pending, and
    // keeping it forever would let a room deleted elsewhere bypass the redirect
    // below (#765 review).
    for (const [id, confirmationAtCreation] of [...createdRoomIdsRef.current]) {
      if (roomsConfirmations > confirmationAtCreation) createdRoomIdsRef.current.delete(id)
    }
    const known = new Set([...subChannels, ...archivedRooms].map(r => r.id))
    // Back in Main: forget which dead room was already handled, so following
    // the same stale link again is caught instead of showing an empty room
    // (the subtree no longer remounts, #765).
    if (!subId) {
      unknownRoomHandledRef.current = null
      return
    }
    // A cached room list (confirmed === false) cannot prove a room is gone —
    // it may simply predate the room (issue #825).
    if (roomsLoading || roomsError || roomsConfirmed === false) return
    if (known.has(subId)) return
    if (createdRoomIdsRef.current.has(subId)) return
    if (unknownRoomHandledRef.current === subId) return
    unknownRoomHandledRef.current = subId
    addToast("That room no longer exists. You're back in Main.", 'error')
    navigate(`/channel/${id}`, { replace: true })
  }, [subId, roomsLoading, roomsError, roomsConfirmed, roomsConfirmations, subChannels, archivedRooms, addToast, navigate, id])

  // Jump targets (search results, quoted replies) may sit outside the loaded
  // latest-50 window: load history pages until the target is rendered, then
  // highlight so MessageItem scrolls it into view (#455). A deleted/expired
  // target and a failed page fetch get different notices; a jump cancelled by
  // a channel switch is dropped silently.
  const handleJumpToMessage = useCallback((messageId: string) => {
    void jumpToMessage(messageId).then(result => {
      if (result === 'found') {
        setHighlightMessageId(messageId)
      } else if (result === 'missing') {
        addToast('That message is no longer available.', 'error')
      } else if (result === 'error') {
        addToast('Could not load that message. Try again.', 'error')
      }
    })
  }, [jumpToMessage, addToast])

  const handleReply = useCallback((message: ChatMessage) => {
    const senderName = members.find(m => m.user_id === message.sender_id)?.character_name || message.sender?.display_name || null
    setReplyTo({ id: message.id, content: message.content, senderName })
  }, [members])

  // Player-facing report (#467): insert into abuse_reports with the message
  // and channel attached so admins get full context. The toast is the only
  // feedback; the sheet stays open on failure so the player can retry.
  const { reportMessage } = useReportMessage()
  const handleReportMessage = useCallback(async (message: ChatMessage, reason: string) => {
    if (!user) throw new Error('Not signed in')
    const error = await reportMessage(user.id, message, reason)
    if (error) {
      console.error('Failed to submit report:', error)
      // 23505 = the (reporter, message) unique index: one report per message.
      addToast(
        error.code === '23505'
          ? "You've already reported this message."
          : 'Failed to submit report. Please try again.',
        'error',
      )
      throw error
    }
    addToast('Report submitted. Thank you for helping keep the game safe. You can message the server admin directly from Messages → Message Admin.')
  }, [user, reportMessage, addToast])

  // The toggle (optimistic flip + in-flight guard) lives in useMessages;
  // this wrapper only toasts on a real write failure. The callback stays
  // stable (required for React.memo on MessageItem) because toggleReaction
  // is stable per channel/user.
  const handleToggleReaction = useCallback(async (messageId: string, emoji: string) => {
    try {
      await toggleReaction(messageId, emoji)
    } catch (err) {
      console.error('Failed to toggle reaction:', err)
      addToast('Failed to update reaction.', 'error')
    }
  }, [toggleReaction, addToast])

  // Optimistic favorite toggle (#672): the star flips in the hook before the
  // write lands; a failed write rolls back there and is rethrown here, so the
  // only feedback left is the toast. The direction is read from a ref mirror
  // (not the favoriteIds closure) so this callback stays stable for
  // React.memo on MessageItem (#408).
  const favoriteIdsRef = useRef(favoriteIds)
  favoriteIdsRef.current = favoriteIds
  const handleToggleFavorite = useCallback(async (messageId: string) => {
    const wasFavorite = favoriteIdsRef.current.has(messageId)
    try {
      await toggleFavorite(messageId)
    } catch (err) {
      console.error('Failed to toggle favorite:', err)
      addToast(
        wasFavorite
          ? 'Could not remove favorite. Please try again.'
          : 'Could not save favorite. Please try again.',
        'error'
      )
    }
  }, [toggleFavorite, addToast])

  // Mark as unread (#806): the RPC rewinds the surface's read mark, and the
  // gate above then holds it until the viewer leaves. The gate closes BEFORE
  // the write — otherwise a live message or a foreground return can advance the
  // read mark between request and reply and silently erase the rewind — and
  // reopens if the write fails. Reads already in flight are awaited (both hooks
  // serialize their read writes), so nothing can commit after the rewind. The
  // write lands immediately (not on unmount) so closing the tab keeps it.
  const { markUnreadMessage } = useMarkMessageUnread()
  const handleMarkUnread = useCallback(async (message: ChatMessage) => {
    if (!user?.id) return
    const previousHold = unreadHoldRef.current
    unreadHoldRef.current = `${message.channel_id}:${message.sub_channel_id ?? 'main'}`
    // A failed write must not release an earlier successful mark.
    await Promise.all([waitForMainReads(), waitForRoomReads()])
    const error = await markUnreadMessage(message.id)
    if (error) {
      unreadHoldRef.current = previousHold
      console.error('Failed to mark message unread:', error)
      addToast('Could not mark that message as unread.', 'error')
      return
    }
    // The room tabs read their own counts; without this the marked room keeps
    // showing "read" until the channel remounts.
    refetchRoomUnread()
    addToast("Marked as unread. You'll see it in the Lobby.")
    // The Lobby/message INSERT listeners refresh on their own; the launcher
    // badge has no listener on this surface, so refresh it here.
    void refreshAppBadge(user.id, preferences?.badge_enabled !== false)
  }, [user?.id, markUnreadMessage, addToast, preferences?.badge_enabled, refetchRoomUnread, waitForMainReads, waitForRoomReads])

  // Snapshot parity (#672): the favorites snapshot holds rows the timeline
  // may not, so a local edit/delete patches it too — otherwise an old
  // favorite edited from the Favorites view would stay stale until the next
  // channel load. Only applied after the write succeeds; MessageItem already
  // shows an inline error on failure.
  const handleEditMessage = useCallback(async (id: string, content: string) => {
    await editMessage(id, content)
    patchFavoriteMessage(id, { content, is_edited: true })
  }, [editMessage, patchFavoriteMessage])

  const handleDeleteMessage = useCallback(async (id: string) => {
    await deleteMessage(id)
    patchFavoriteMessage(id, { is_deleted: true })
  }, [deleteMessage, patchFavoriteMessage])

  // Dice-roll mentions need user_id/character_name plus per-ability modifiers;
  // the message list also needs the avatar sources (#743).
  // channel_members.attributes is a JSON object, so adapt the
  // narrow Member shape for MessageList. Declared above the early returns so
  // the hook count stays identical between the loading and loaded renders
  // (Rules of Hooks — a mismatch here crashes ChannelView on every cold load).
  const chatMembers = useMemo<Member[]>(() => members.map(m => ({
    user_id: m.user_id,
    character_name: m.character_name,
    attributes: (m.attributes as Record<string, number> | null) ?? undefined,
    character_avatar_url: m.character_avatar_url
  })), [members])

  // Favorites view (#672): favorites outside the loaded timeline window come
  // from the favorites snapshot (useMessageFavorites fetches the rows), so
  // the user never has to page history to see them. Membership always comes
  // from favoriteIds; a row held in the live window wins over its snapshot
  // copy, which keeps edits/deletes/reactions consistent for in-window
  // favorites.
  // A send the viewer just started is exempt from both filters (#799): an
  // optimistic row is neither favorite nor whisper, so filtering it out would
  // hide its failed bubble and Retry until the filter is turned off.
  const visibleMessages = useMemo(() => {
    const isOwnPending = (m: ChatMessage) => Boolean(m.pending) && m.sender_id === user?.id
    if (showWhispersOnly) {
      // Same visibility clause as the messages SELECT policy: sender, target
      // and the channel GM (#632). RLS already hides everyone else's.
      // shortcut: only the loaded 50-message window is filtered; fold this
      // into the server-backed filter when the favorites lookup lands.
      return messages.filter(m =>
        isOwnPending(m) ||
        (!!m.whisper_to && (m.sender_id === user?.id || m.whisper_to === user?.id || isGM)),
      )
    }
    if (!showFavoritesOnly) return messages
    const liveById = new Map(messages.map(m => [m.id, m]))
    const snapshotById = new Map(favoriteMessages.map(m => [m.id, m]))
    const out: ChatMessage[] = []
    for (const m of messages) {
      if (favoriteIds.has(m.id) || isOwnPending(m)) out.push(m)
    }
    for (const id of favoriteIds) {
      if (liveById.has(id)) continue
      const snapshot = snapshotById.get(id)
      if (snapshot) out.push(snapshot)
    }
    out.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    return out
  }, [showFavoritesOnly, showWhispersOnly, messages, favoriteIds, favoriteMessages, user?.id, isGM])

  // Stable callback identity so MessageItem's React.memo isn't defeated on
  // every ChannelView render (#408). Keyed on myMemberInfo?.id so the identity
  // only changes when the viewer's member row changes; MessageItem invokes it
  // with no arguments, so the member id is closed over here.
  const handleEditCharacter = useCallback(() => {
    if (!myMemberInfo?.id) return
    openSidebar('action')
    setEditingMemberId(myMemberInfo.id)
  }, [myMemberInfo?.id, openSidebar])

  // Player-list whisper shortcut (#632): the drawer covers the composer on
  // mobile, so close it first. The whisper starts on the next frame: the
  // drawer's focus trap restores focus to its trigger when it deactivates,
  // which would otherwise steal it right back from the composer.
  const handleWhisperFromList = useCallback((userId: string) => {
    closeSidebar('whisper')
    requestAnimationFrame(() => composerRef.current?.startWhisper(userId))
  }, [closeSidebar])

  // Progressive paint (#346): header first (skeleton name while the channel
  // itself loads) plus skeleton message bubbles, instead of a full-screen
  // spinner that blanks everything including the header. Only the channel shell
  // gates this: a room's messages still loading paint inside the timeline, so a
  // room switch keeps the header, tabs, composer and sidebar mounted (#765).
  if (channelLoading) {
    return (
      <div className="fixed inset-0 flex overflow-hidden bg-white dark:bg-surface-800">
        <div className="flex-1 flex flex-col min-w-0 bg-surface-50 dark:bg-surface-900 border-r border-surface-200 dark:border-surface-700">
          <div className="px-4 sm:px-6 py-4 bg-white dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700 flex items-center justify-between shadow-sm z-10">
            <div className="flex items-center space-x-3 min-w-0">
              <Link to="/" replace className="text-surface-500 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors" aria-label="Back to Lobby">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              </Link>
              {channel ? (
                <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100 truncate">{channel.name}</h2>
              ) : (
                <div data-testid="channel-name-skeleton" className="h-6 w-40 rounded bg-surface-200 dark:bg-surface-700 animate-pulse" />
              )}
            </div>
            <div className="flex items-center min-h-11">
              <ConnectionStatus />
            </div>
          </div>
          <MessageSkeletons />
        </div>
      </div>
    )
  }

  if (myMemberInfo?.is_blocked) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-surface-50 dark:bg-surface-900 px-4">
        <h2 className="text-xl font-medium text-surface-900 dark:text-surface-100 mb-2">Access Removed</h2>
        <p className="text-surface-500 dark:text-surface-400 mb-6">You&apos;ve been removed from this channel.</p>
        <Link to="/" replace className="text-primary-600 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-200 font-medium">Return to Lobby</Link>
      </div>
    )
  }

  if (error && !channel) {
    const offline = isOfflineNow()
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-surface-50 dark:bg-surface-900 px-4">
        <h2 className="text-xl font-medium text-surface-900 dark:text-surface-100 mb-2">
          {offline ? 'Not available offline' : 'Could not load this channel'}
        </h2>
        <p className="text-surface-500 dark:text-surface-400 mb-6">
          {offline
            ? 'Open this channel once while connected and it will be readable offline.'
            : 'There was a problem fetching this channel.'}
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={refetch}
            className="inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary-600 text-base font-medium text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 sm:text-sm"
          >
            Retry
          </button>
          <Link
            to="/"
            replace
            className="inline-flex justify-center rounded-md border border-surface-300 dark:border-surface-600 shadow-sm px-4 py-2 bg-white dark:bg-surface-800 text-base font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 sm:text-sm"
          >
            Back to Lobby
          </Link>
        </div>
      </div>
    )
  }

  if (error || !channel) {
    return <Navigate to="/" replace />
  }

  if (!myMemberInfo && !isGM) {
    return <Navigate to={`/join/${channel.id}`} replace />
  }

  // Omit the GM from the whisper target list (or omit the current user)
  const whisperableMembers = members.filter(m => m.user_id !== myMemberInfo?.user_id)

  // Active-player modal: selectable members are non-blocked, non-GM players
  // (the GM's own row is not a valid active player).
  const activePlayerMembers = members.filter(m => !m.is_blocked && m.user_id !== channel.gm_id)
  const currentActiveIds = members.filter(m => m.is_active_player && !m.is_blocked).map(m => m.user_id)

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-white dark:bg-surface-800">
      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto bg-surface-50 dark:bg-surface-900 border-r border-surface-200 dark:border-surface-700">
        <div className="px-4 sm:px-6 py-4 short:py-1 bg-white dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700 flex items-center justify-between shadow-sm z-10">
          <div className="flex items-center space-x-3 min-w-0">
            <Link to="/" replace className="text-surface-500 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors" aria-label="Back to Lobby">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </Link>
            {channel.avatar_url ? (
              <SignedImg
                src={channel.avatar_url}
                alt=""
                referrerPolicy="no-referrer"
                data-testid="channel-header-avatar"
                className="h-9 w-9 rounded-full object-cover flex-shrink-0"
              />
            ) : (
              <div data-testid="channel-header-avatar" className="h-9 w-9 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center text-primary-500 dark:text-primary-400 flex-shrink-0">
                {(channel.name[0] || '#').toUpperCase()}
              </div>
            )}
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100 truncate">{channel.name}</h2>
          </div>

          {/* Tools live in the sidebar menu (issue #382): search + roll history */}
          <div className="flex items-center">
            <ConnectionStatus />
            <button
              type="button"
              aria-label={showFavoritesOnly ? 'Show all messages' : 'Show favorites only'}
              aria-pressed={showFavoritesOnly}
              title="Favorites"
              onClick={() => { setWhispersOnlyChannel(null); setFavoritesOnlyChannel(showFavoritesOnly ? null : id ?? null) }}
              className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm transition-colors ${
                showFavoritesOnly
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                  : 'text-surface-500 hover:text-primary-600 dark:text-surface-400 dark:hover:text-primary-400'
              }`}
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill={showFavoritesOnly ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
              </svg>
              <span className="hidden sm:inline">Favorites</span>
            </button>
            <button
              type="button"
              aria-label={showWhispersOnly ? 'Show all messages' : 'Show whispers only'}
              aria-pressed={showWhispersOnly}
              title="Whispers"
              onClick={() => {
                if (showWhispersOnly) {
                  setWhispersOnlyChannel(null)
                } else {
                  setFavoritesOnlyChannel(null)
                  setWhispersOnlyChannel(id ?? null)
                }
              }}
              className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm transition-colors ${
                showWhispersOnly
                  ? 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
                  : 'text-surface-500 hover:text-primary-600 dark:text-surface-400 dark:hover:text-primary-400'
              }`}
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <span className="hidden sm:inline">Whispers</span>
            </button>
            {/* Mobile Sidebar Toggle. A GM with pending applications gets the
                same count badge the Settings row carries, so the queue is
                visible before the sidebar is opened (#722). The count goes in
                the label too: an aria-label replaces the button's contents, so
                the badge alone would never be announced. */}
            <button
              type="button"
              aria-label={
                pendingJoinRequests.length > 0
                  ? `Toggle sidebar menu, ${pendingJoinRequests.length} pending join ${pendingJoinRequests.length === 1 ? 'request' : 'requests'}`
                  : 'Toggle sidebar menu'
              }
              aria-expanded={showMobileSidebar}
              onClick={() => (showMobileSidebar ? closeSidebar('toggle') : openSidebar('toggle'))}
              className="relative lg:hidden text-surface-500 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 p-2 -mr-2 rounded-md bg-surface-50 dark:bg-surface-900 hover:bg-primary-50 dark:hover:bg-primary-950"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              {pendingJoinRequests.length > 0 && (
                <span
                  role="img"
                  aria-label={`${pendingJoinRequests.length} pending join ${pendingJoinRequests.length === 1 ? 'request' : 'requests'}`}
                  className="absolute top-0 right-0 -mr-1 -mt-1 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-xs font-semibold bg-primary-600 text-white"
                >
                  {pendingJoinRequests.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {channel.is_archived && (
          <div className="px-4 py-2 bg-surface-200 dark:bg-surface-700 text-surface-700 dark:text-surface-300 text-sm text-center" role="status">
            This channel is archived and read-only. It can be restored by the GM.
          </div>
        )}

        <SubChannelTabs
          channelId={channel.id}
          channelName={channel.name}
          subChannels={subChannels}
          counts={roomUnread}
          activeSubId={subId ?? null}
          loading={roomsLoading}
          error={roomsError}
          isGM={isGM}
          onCreate={() => setShowCreateRoom(true)}
          onManage={() => setShowManageRooms(true)}
          onRetry={refetchRooms}
        />

        {/* Remount per room: an unsaved draft (or a save error) must never
            carry over and land on another room's status (#752). */}
        <ChannelStatusBar
          key={subId ?? 'main'}
          channelId={channel.id}
          subChannelId={subId ?? null}
          statusText={subId ? (activeRoom?.status_text ?? null) : channel.status_text}
          activePlayers={members.filter(m => m.is_active_player && !m.is_blocked)}
          // A deep-linked room that has not resolved yet has no status to show;
          // editing would save an empty draft over the real one, so keep the
          // bar read-only until the room row is available (#752).
          isGM={isGM && (!subId || !!activeRoom)}
          onUpdate={text => (subId ? patchRoomStatus(subId, text) : refetch())}
        />

        {/* Issue #825: one quiet line when the timeline on screen came from
            this device instead of the network. The long explanation lives in
            the offline header chip, not here. */}
        {messagesStale && messagesCachedAt && messages.length > 0 && (
          <div
            role="status"
            data-testid="saved-copy-notice"
            className="px-4 py-1.5 sm:px-6 bg-surface-100 dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700 text-xs text-surface-600 dark:text-surface-300 truncate"
          >
            Showing saved messages · Last updated {channelTimestamp(messagesCachedAt)}
          </div>
        )}

        {messagesError && messages.length === 0 && (
          <div className="px-4 py-2 bg-red-50 dark:bg-red-950 border-b border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm flex items-center justify-between gap-3" role="alert">
            <span>
              {messagesRetrying
                ? 'Retrying…'
                : isOfflineNow()
                  ? 'Not available offline. Open this channel once while connected.'
                  : 'Failed to load messages. Try again.'}
            </span>
            <button
              type="button"
              onClick={refreshMessages}
              disabled={messagesRetrying}
              aria-label="Retry loading messages"
              className="flex-shrink-0 inline-flex items-center justify-center min-h-11 rounded-md border border-red-300 dark:border-red-700 px-2 py-1 font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900 disabled:opacity-50"
            >
              Retry
            </button>
          </div>
        )}

        {catchUpError && (
          <div className="px-4 py-2 bg-red-50 dark:bg-red-950 border-b border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm flex items-center justify-between gap-3" role="alert">
            <span>Could not load X-Card alerts. Try again.</span>
            <button
              type="button"
              onClick={retryCatchUp}
              aria-label="Retry loading X-Card alerts"
              className="flex-shrink-0 inline-flex items-center justify-center min-h-11 rounded-md border border-red-300 dark:border-red-700 px-2 py-1 font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900"
            >
              Retry
            </button>
          </div>
        )}

        {alertActive && (
          <div className="px-4 py-2 bg-red-600 border-b border-red-700 dark:border-red-500 text-white text-sm flex items-center justify-between" role="alert">
            <span className="flex items-center space-x-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="16" rx="2" strokeWidth="2" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 8l8 8M16 8l-8 8" />
              </svg>
              <span>
                X-Card triggered{alertCount > 1 ? ` (${alertCount})` : ''}.
              </span>
            </span>
            <button type="button" onClick={dismissAlert} className="relative text-white hover:text-red-100 p-1 after:content-[''] after:absolute after:-inset-2.5" aria-label="Dismiss X-Card alert">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        )}

        {/* #885: overflow-y-auto above is a safety valve — when chrome plus a
            tall draft exceed a short viewport, scrolling still reaches Send. */}
        <div data-testid="messages-region" className="relative flex flex-col flex-1 min-h-0">
          {/* Favorites view (#672): the favorites fetch runs alongside the
              timeline fetch, and the user can toggle before it lands — show
              skeletons instead of a lying empty state. In Favorites mode the
              list is a complete store, so there is no history paging, no
              unread divider, and errors/retry belong to the favorites
              fetch. */}
          {showFavoritesOnly && favoritesLoading ? (
            <div data-testid="favorites-loading" aria-label="Loading favorites" aria-busy="true" className="flex-1 overflow-y-auto p-4 space-y-4">
              {[0, 1, 2].map(i => (
                <div key={i} className="flex space-x-3">
                  <div className="h-8 w-8 rounded-full bg-surface-200 dark:bg-surface-700 animate-pulse flex-shrink-0" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-3 w-24 rounded bg-surface-200 dark:bg-surface-700 animate-pulse" />
                    <div className="h-3 w-2/3 rounded bg-surface-200 dark:bg-surface-700 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : messagesLoading || loadedScope !== surfaceKey ? (
            // The rows still in state can belong to the room the player just
            // left (#765 review): paint the skeleton until this visit's window
            // is the one on screen.
            <MessageSkeletons />
          ) : (
          <MessageList
            key={`${channel.id}:${subId ?? 'main'}${showFavoritesOnly ? ':favorites' : ''}${showWhispersOnly ? ':whispers' : ''}`}
            messages={visibleMessages}
            isGM={isGM}
            onEdit={handleEditMessage}
            onDelete={handleDeleteMessage}
            onRollDice={sendDiceRoll}
            highlightMessageId={highlightMessageId}
            members={chatMembers}
            gameSystem={channel.game_system}
            reactionsByMessage={reactions}
            onToggleReaction={handleToggleReaction}
            onReply={handleReply}
            onJumpToMessage={handleJumpToMessage}
            lastReadAt={showFavoritesOnly || showWhispersOnly ? null : (lastReadAt ?? myMemberInfo?.last_read_at)}
            boundaryRevision={showFavoritesOnly || showWhispersOnly ? undefined : boundaryRevision}
            onRetry={retryMessage}
            onRemovePending={removePendingMessage}
            onReport={handleReportMessage}
            onRetryLoad={showFavoritesOnly ? refetchFavorites : refreshMessages}
            // Open the mobile sidebar with the editor: the modal renders inside
            // the sidebar, whose translate-x-full transform would otherwise
            // become the containing block for its fixed positioning.
            onEditCharacter={myMemberInfo?.id ? handleEditCharacter : undefined}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onMarkUnread={handleMarkUnread}
            emptyMessage={showFavoritesOnly ? 'No favorite messages yet. Star a message to find it here.' : showWhispersOnly ? 'No whispers here yet. Whispers you send or receive show up in this view.' : (subId ? (activeVisibility === 'private' ? 'Private room — only invited players and the GM can see it.' : activeVisibility === 'gm' ? 'Only the GM can see this room.' : `No messages in ${activeRoomName} yet. Start the conversation.`) : undefined)}
            error={showFavoritesOnly ? favoritesError : messagesError}
            hasMore={showFavoritesOnly || showWhispersOnly ? false : hasMore}
            loadingOlder={loadingOlder}
            onLoadOlder={showFavoritesOnly || showWhispersOnly ? undefined : loadOlder}
          />
          )}

          {!channel.is_archived && activeCapabilities.allow_dice && (
            <DiceRollerFab
              channelId={channel.id}
              popup={isMobile}
              onRoll={(notation) => sendDiceRoll(notation, replyTo?.id)}
              onOpenHistory={() => setShowRollHistory(true)}
            />
          )}
        </div>
        
        {!channel.is_archived && (
          // #885: the column scrolls on short viewports, and the message list
          // calls scrollIntoView (unread divider, jumps). Pinning the composer
          // keeps Send on screen when that scrolls the column.
          <div className="sticky bottom-0 z-10">
            <MessageComposer 
              ref={composerRef}
              channelId={channel.id}
              subChannelId={subId ?? null}
              roomName={subId ? activeRoomName : channel.name}
              capabilities={activeCapabilities}
              isGM={isGM} 
              members={whisperableMembers} 
              npcs={npcs}
              onSendMessage={sendMessage} 
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              onXCard={() => triggerXCard()}
            />
          </div>
        )}
      </div>

      {/* Mobile Sidebar Overlay */}
      {showMobileSidebar && (
        <div
          data-testid="sidebar-overlay"
          aria-hidden="true"
          className="fixed inset-0 bg-surface-600 bg-opacity-75 dark:bg-surface-900 dark:bg-opacity-80 z-20 lg:hidden"
          onClick={() => closeSidebar('backdrop')}
        />
      )}

      {/* Sidebar */}
      <div ref={sidebarRef} className={`
        absolute inset-y-0 right-0 z-30 w-80 max-w-[calc(100vw-1rem)] bg-white dark:bg-surface-800 overflow-y-auto border-l border-surface-200 dark:border-surface-700
        transform transition-transform duration-300 ease-in-out motion-reduce:transition-none
        lg:relative lg:translate-x-0
        ${showMobileSidebar ? 'translate-x-0' : 'translate-x-full'}
      `}>
        {/* Dedicated close X (issue #511), positioned like the header hamburger.
            Rendered only while the drawer is open: when closed the sidebar
            (and its focus target) sits behind transform, and an always-mounted
            off-screen "Close sidebar" button leaks into a11y queries and the
            help-screenshot Close-dismissal flow (#511). */}
        {showMobileSidebar && (
          <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => closeSidebar('button')}
          data-testid="sidebar-close"
          className="lg:hidden absolute top-2 right-2 p-2 text-surface-500 dark:text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        )}
        <MemberList
          members={members} 
          isGM={isGM} 
          gmId={channel.gm_id}
          myUserId={myMemberInfo?.user_id}
          channelId={channel.id}
          onUpdate={refetch}
          onPortraitUpdate={refreshMembers}
          gameSystem={channel.game_system}
          editingMemberId={editingMemberId}
          onEditMember={setEditingMemberId}
          canWhisper={activeCapabilities.allow_whispers && !channel.is_archived}
          onWhisperTo={handleWhisperFromList}
        />
        <div data-testid="sidebar-menu">
          {/* Table tools — available to everyone (issue #346) */}
          <p className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-surface-400 dark:text-surface-400">Table</p>
          <div className="divide-y divide-surface-100 dark:divide-surface-700 border-t border-surface-100 dark:border-surface-700">
            {channel.map_url && (
              <a
                href={channel.map_url}
                target="_blank"
                rel="noreferrer"
                className={SIDEBAR_MENU_ITEM}
              >
                Map
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowRollHistory(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Rolls
            </button>
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setShowNotificationSettings(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Notifications
            </button>
            {channel.resources_url && (
              <a
                href={channel.resources_url}
                target="_blank"
                rel="noreferrer"
                className={SIDEBAR_MENU_ITEM}
              >
                Resources
              </a>
            )}
            {channel.safety_tools_url && (
              <a
                href={channel.safety_tools_url}
                target="_blank"
                rel="noreferrer"
                className={SIDEBAR_MENU_ITEM}
              >
                Safety Tools Doc
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowSafetyTools(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Safety Tools
            </button>
            <button
              type="button"
              onClick={() => setShowMedia(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Channel Media
            </button>
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className={SIDEBAR_MENU_ITEM}
            >
              Help
            </button>
          </div>

          {/* Campaign notes (#762), shared across every room in the channel. */}
          <p className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-surface-400 dark:text-surface-400">Notes</p>
          <div
            data-testid="sidebar-menu-notes"
            className="divide-y divide-surface-100 dark:divide-surface-700 border-t border-surface-100 dark:border-surface-700"
          >
            <button
              type="button"
              onClick={() => setNotesScope('character')}
              className={SIDEBAR_MENU_ITEM}
            >
              Character Notes
            </button>
            <button
              type="button"
              onClick={() => setNotesScope('party')}
              className={SIDEBAR_MENU_ITEM}
            >
              Party Notes
            </button>
            {isGM && (
              <button
                type="button"
                onClick={() => setNotesScope('gm')}
                className={SIDEBAR_MENU_ITEM}
              >
                GM Notes
              </button>
            )}
          </div>

          {isGM && (
            <>
              {/* GM-only tools */}
              <p className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-surface-400 dark:text-surface-400">GM Tools</p>
              <div className="divide-y divide-surface-100 dark:divide-surface-700 border-t border-surface-100 dark:border-surface-700">
                {gmOnlyResourcesUrl && (
                  <a
                    href={gmOnlyResourcesUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={SIDEBAR_MENU_ITEM}
                  >
                    GM Resources
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setShowNpcs(true)}
                  className={SIDEBAR_MENU_ITEM}
                >
                  NPCs
                </button>
                <button
                  type="button"
                  onClick={() => setShowManageRooms(true)}
                  className={SIDEBAR_MENU_ITEM}
                >
                  Rooms
                </button>
                <button
                  type="button"
                  onClick={() => setShowActivePlayer(true)}
                  className={SIDEBAR_MENU_ITEM}
                >
                  Active Player
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className={SIDEBAR_MENU_ITEM}
                >
                  Settings
                  {pendingJoinRequests.length > 0 && (
                    <span
                      role="img"
                      aria-label={`${pendingJoinRequests.length} pending join ${pendingJoinRequests.length === 1 ? 'request' : 'requests'}`}
                      className="ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-xs font-semibold bg-primary-600 text-white"
                    >
                      {pendingJoinRequests.length}
                    </span>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {showNotificationSettings && (
        <ChannelNotificationSettingsModal
          channelId={channel.id}
          myMemberId={myMemberInfo?.id}
          onClose={() => setShowNotificationSettings(false)}
        />
      )}

      {notesScope && (
        <CampaignNotesModal
          channelId={channel.id}
          initialScope={notesScope}
          isGM={isGM}
          readOnly={channel.is_archived}
          members={members}
          myUserId={user?.id}
          onClose={() => setNotesScope(null)}
        />
      )}

      {showSettings && isGM && (
        <ChannelSettings 
          channel={channel} 
          gmOnlyResourcesUrl={gmOnlyResourcesUrl}
          hasPassword={hasPassword}
          onClose={() => setShowSettings(false)} 
          onUpdate={() => {
            refetch()
            // A decision or a re-list changes the pending count behind the badge.
            refetchJoinRequests()
          }}
        />
      )}

      {showCreateRoom && isGM && (
        <CreateRoomModal
          existingActiveRoomCount={subChannels.length}
          isArchived={channel.is_archived}
          members={inviteCandidates}
          membersLoading={channelLoading}
          membersError={error}
          // Roster-only refetch: a full refetch would blank the channel behind
          // the dialog (and unmount it) while the GM retries.
          onRetryMembers={refreshMembers}
          onCreate={createRoom}
          onCreated={(roomId) => {
            createdRoomIdsRef.current.set(roomId, roomsConfirmations)
            setShowCreateRoom(false)
            // The room list does not add the new row locally, and the creating
            // client must not wait for a realtime echo now that the route
            // change no longer remounts this hook (#765).
            refetchRooms()
            navigate(channelRoomPath(channel.id, roomId))
          }}
          onClose={() => setShowCreateRoom(false)}
        />
      )}

      {showManageRooms && isGM && (
        <ManageSubChannelsModal
          channelId={channel.id}
          subChannels={subChannels}
          archivedRooms={archivedRooms}
          loading={roomsLoading}
          error={roomsError}
          onClose={() => setShowManageRooms(false)}
          onRename={renameRoom}
          onSetArchived={setRoomArchived}
          onSetCapabilities={setRoomCapabilities}
          onSetVisibility={setRoomVisibility}
          onAddMember={addRoomMember}
          onRemoveMember={removeRoomMember}
          members={inviteCandidates}
          roomMembers={roomMembers}
          onRemove={removeRoom}
          onOpenRoom={(roomId) => {
            // Close first: the channel subtree no longer remounts on a room
            // switch (#765), so an open manager would sit over the new room.
            setShowManageRooms(false)
            navigate(channelRoomPath(channel.id, roomId))
          }}
          onRetry={refetchRooms}
        />
      )}

      {showRollHistory && (
        <RollHistoryModal
          channelId={channel.id}
          onClose={() => setShowRollHistory(false)}
        />
      )}

      {showSearch && (
        <SearchModal
          channelId={channel.id}
          onClose={() => setShowSearch(false)}
          onJumpToMessage={handleJumpToMessage}
          subChannelId={subId}
          rooms={subChannels.map(r => ({ id: r.id, name: r.name }))}
        />
      )}

      {showSafetyTools && (
        <SafetyToolsModal
          channelId={channel.id}
          safetyToolsUrl={channel.safety_tools_url}
          isGM={isGM}
          onClose={() => setShowSafetyTools(false)}
        />
      )}

      {showMedia && (
        <ChannelMediaPanel
          channelId={channel.id}
          roomIds={mediaRoomIds}
          canInsert={isGM && !channel.is_archived}
          onInsert={(paths) => composerRef.current?.insertImages(paths)}
          onClose={() => setShowMedia(false)}
        />
      )}

      {showHelp && (
        <ChannelHelpModal
          onClose={() => setShowHelp(false)}
          onReportBug={() => { setShowHelp(false); navigate('/messages?compose=bug') }}
        />
      )}

      {showNpcs && isGM && (
        <NpcManagementModal
          channelId={channel.id}
          onClose={() => setShowNpcs(false)}
          onUpdate={refetchNpcs}
        />
      )}

      {showActivePlayer && isGM && (
        <ActivePlayerModal
          channelId={channel.id}
          members={activePlayerMembers}
          currentActiveIds={currentActiveIds}
          onClose={() => setShowActivePlayer(false)}
          onSaved={refetch}
        />
      )}
    </div>
  )
}
