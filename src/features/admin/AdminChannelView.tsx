import { useEffect, useMemo, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useIsServerAdmin } from '../../hooks/useIsServerAdmin'
import { LinkifiedText } from '../../components/LinkifiedText'
import { Markdown } from '../../components/Markdown'
import { SignedImg } from '../../components/SignedImg'
import { useAdminChannelMessages, type AdminChannelMessage } from './useAdminChannelMessages'
import { gameSystemLabelOrRaw } from '../channels/lobbyFormat'
import { ListingBadge } from './ListingBadge'
import { sortMembers } from '../../lib/memberOrder'

// Pure link sanitizer; hoisted so ReactMarkdown gets a stable reference.
// Mirrors the chat urlTransform minus the dice/check/user chips, which are
// interactive player affordances with no meaning in a read-only admin view.
function urlTransform(url: string): string {
  const protocols = ['http', 'https', 'mailto', 'tel']
  try {
    const parsed = new URL(url)
    if (protocols.includes(parsed.protocol.replace(':', ''))) return url
  } catch {
    // Relative URLs are fine
    if (url.startsWith('/') || url.startsWith('#') || url.startsWith('?')) return url
    // Bare private-bucket object paths ({channel_id}/{folder}/{uuid}.jpg) are
    // allowed so message images survive into the markdown img renderer, which
    // exchanges them for signed URLs. No scheme, so nothing to sanitize.
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//.test(url)) return url
  }
  return ''
}

function formatTimestamp(createdAt: string): string {
  return new Date(createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function senderLabel(message: AdminChannelMessage): string {
  return message.sender_display_name || message.sender_character_name || 'Unknown'
}

// #788: the admin view renders its own message list (not MessageItem), so it
// needs its own avatar. Same fallback chain as the app: per-channel character
// portrait (#743) → account picture → initial. SignedImg exchanges the private
// bucket path for a signed URL, which the widened images_select policy now
// allows for a server admin who is not a channel member.
function AdminAvatar({ characterAvatarUrl, accountAvatarUrl, label, size }: {
  characterAvatarUrl?: string | null
  accountAvatarUrl?: string | null
  label: string
  size: 'sm' | 'md'
}) {
  const src = characterAvatarUrl || accountAvatarUrl || ''
  const className = size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'
  if (src) {
    return (
      <SignedImg
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        className={`${className} rounded-full object-cover shrink-0`}
      />
    )
  }
  return (
    // A div, not a span: the roster rows use the first span for the character
    // name, and this fallback must stay out of that lookup.
    <div aria-hidden="true" className={`${className} rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center text-primary-500 dark:text-primary-400 font-medium shrink-0`}>
      {label.trim()[0]?.toUpperCase() || '?'}
    </div>
  )
}

// Read-only channel view for the server admin console (issue #550). No
// composer, no edit/delete/reaction/reply/report affordances: admins are not
// channel members, so even a hand-crafted write would fail RLS, and the UI
// offers no path to attempt one.
export function AdminChannelView() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  // #788: returning to the console must land on the view the admin left
  // (tab, filters, sort). The list passes its query string through router
  // state so this route's own URL stays the plain channel path.
  const backToAdmin = `/admin${(location.state as { adminSearch?: string } | null)?.adminSearch ?? ''}`
  const { isServerAdmin, loading: adminLoading } = useIsServerAdmin()
  // Non-admins issue no RPC: without a channel id the hook stays idle.
  const { messages, loading, error, hasMore, loadingOlder, loadOlder, refetch, channel, channelLoading, channelError, channelMissing, refetchChannel, members, membersLoading, membersError, refetchMembers } =
    useAdminChannelMessages(isServerAdmin ? id : undefined)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Set to the container's height before a load-older prepend; the list then
  // keeps the viewport on the previously visible content instead of jumping.
  const loadOlderHeightRef = useRef<number | null>(null)
  // Last channel whose newest page was pinned to the bottom. Anchors once per
  // channel (initial load and each channel switch, like regular channels), not
  // on refetches or older-page prepends.
  const anchoredChannelRef = useRef<string | null>(null)

  // Recreate renderers once: nothing the closures capture ever changes, so
  // ReactMarkdown keeps a stable `components` reference and never re-parses.
  const renderers = useMemo(() => ({
    img: ({ node: _node, src, alt, ...props }: React.ComponentProps<'img'> & { node?: unknown }) => (
      <SignedImg
        src={src}
        alt={alt || 'Image'}
        className="max-w-full h-auto rounded-lg shadow-sm my-2 object-contain max-h-96"
        loading="lazy"
        referrerPolicy="no-referrer"
        reserveBox
        {...props}
      />
    ),
  }), [])

  // Same roster order as the channel sidebar (#571): GM first, then players
  // by character name A-Z case-insensitively. channel is still possibly null
  // here (the early return below runs after hooks), hence the optional chain.
  const orderedMembers = useMemo(
    () => sortMembers(members, channel?.gm_id ?? null),
    [members, channel?.gm_id],
  )

  // Prepends preserve the current viewport; otherwise (fresh channel page)
  // pin to the newest message at the bottom. The shown channel's own id gates
  // the anchor so a stale previous-channel list cannot claim it mid-switch.
  // The loading flags re-run this when the scroll container mounts.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (loadOlderHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - loadOlderHeightRef.current
      loadOlderHeightRef.current = null
      return
    }
    const shownChannel = messages[messages.length - 1]?.channel_id
    if (shownChannel && shownChannel === id && anchoredChannelRef.current !== id) {
      anchoredChannelRef.current = id
      el.scrollTop = el.scrollHeight
    }
  }, [messages, id, adminLoading, channelLoading])

  const handleLoadOlder = async () => {
    const el = scrollRef.current
    if (el) loadOlderHeightRef.current = el.scrollHeight
    await loadOlder()
  }

  if (!adminLoading && !isServerAdmin) {
    return <Navigate to="/" replace />
  }

  if (adminLoading || channelLoading) {
    return <div className="p-8 text-center text-surface-500">Loading...</div>
  }

  if (channelError) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-red-700 dark:text-red-300 mb-4">Couldn't load this channel.</p>
        <button type="button" onClick={() => refetchChannel()} className="font-semibold text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
        <div className="mt-4"><Link to={backToAdmin} className="inline-flex min-h-11 items-center text-sm text-primary-600 dark:text-primary-400 hover:underline">Back to admin</Link></div>
      </div>
    )
  }

  if (channelMissing || !channel) {
    return (
      <div className="p-8 text-center">
        <p className="text-surface-900 dark:text-surface-100 font-medium mb-2">Channel not found.</p>
        <p className="text-sm text-surface-500 mb-4">It may have been deleted or archived.</p>
        <Link to={backToAdmin} className="inline-flex min-h-11 items-center text-sm text-primary-600 dark:text-primary-400 hover:underline">Back to admin</Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full overflow-hidden bg-white dark:bg-surface-800">
      <div className="p-4 border-b border-surface-200 dark:border-surface-700">
        <div className="flex items-center gap-3">
          <Link to={backToAdmin} aria-label="Back to admin" className="inline-flex min-h-11 min-w-11 items-center justify-center -ml-2 text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-full">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
          </Link>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100 truncate">{channel.name}</h2>
            <div className="text-sm text-surface-500">{gameSystemLabelOrRaw(channel.game_system)} · {channel.member_count} {channel.member_count === 1 ? 'member' : 'members'}</div>
          </div>
        </div>
        <div role="status" className="mt-3 text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/30 rounded px-3 py-2">
          Read-only admin view. You can review messages here, but you can't send any.
        </div>
        {/* #674: the listing behind a listing report. Without the copy an admin
            would have to join the channel to judge the report. #788: collapsed
            by default, like the roster below — a long description used to push
            the messages out of the viewport, and the messages are why the admin
            opened the channel. */}
        {channel.join_mode === 'approval' || channel.listing_takedown_at ? (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer inline-flex items-center gap-2 font-medium text-surface-700 dark:text-surface-300 hover:text-surface-900 dark:hover:text-surface-100 focus:outline-none focus:ring-2 focus:ring-primary-500 rounded">
              <span className="text-xs font-semibold uppercase tracking-wider text-surface-400 dark:text-surface-400">
                Listing
              </span>
              <ListingBadge channel={channel} />
              <span className="text-xs text-surface-500 dark:text-surface-400">
                {channel.pending_request_count} pending
              </span>
            </summary>
            <div className="mt-2 rounded border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-800 p-3">
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs font-medium text-surface-500 dark:text-surface-400">Description</dt>
                  <dd className="whitespace-pre-wrap text-surface-700 dark:text-surface-300">
                    {channel.description ? <LinkifiedText text={channel.description} /> : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-surface-500 dark:text-surface-400">What the GM expects</dt>
                  <dd className="whitespace-pre-wrap text-surface-700 dark:text-surface-300">
                    {channel.constraints ? <LinkifiedText text={channel.constraints} /> : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </details>
        ) : null}
        {/* Channel roster (issue #556): collapsed by default so the messages
        keep the viewport; the count comes from the channel header so it is
        stable while the roster loads. Blocked members stay listed (badged)
        for moderation context. */}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-surface-700 dark:text-surface-300 hover:text-surface-900 dark:hover:text-surface-100 focus:outline-none focus:ring-2 focus:ring-primary-500 rounded">
            Players ({channel.member_count})
          </summary>
          <div className="mt-2">
            {membersLoading ? (
              <p className="text-surface-500">Loading players…</p>
            ) : membersError ? (
              <div className="flex justify-between items-center text-red-700 dark:text-red-300">
                <span>Couldn't load players.</span>
                <button type="button" onClick={() => refetchMembers()} className="font-semibold hover:underline">Retry</button>
              </div>
            ) : members.length === 0 ? (
              <p className="text-surface-500">No players yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {orderedMembers.map(member => (
                  <li key={member.user_id} className="flex items-center gap-2 min-w-0">
                    <AdminAvatar
                      characterAvatarUrl={member.character_avatar_url}
                      accountAvatarUrl={member.avatar_url}
                      label={member.character_name || member.display_name || '?'}
                      size="sm"
                    />
                    <span className="font-medium text-surface-900 dark:text-surface-100 truncate">{member.character_name}</span>
                    {member.display_name && member.display_name !== member.character_name && (
                      <span className="text-surface-500 truncate">{member.display_name}</span>
                    )}
                    {member.user_id === channel.gm_id && (
                      <span className="shrink-0 text-xs px-1.5 py-0.5 rounded bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-300">GM</span>
                    )}
                    {member.is_active_player && (
                      <span className="shrink-0 text-xs px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200">Active player</span>
                    )}
                    {member.is_blocked && (
                      <span className="shrink-0 text-xs px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200">Blocked</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      </div>

      <div ref={scrollRef} data-testid="admin-channel-scroll" className="flex-1 min-h-0 w-full overflow-y-auto overscroll-contain p-4 space-y-6">
        {error && (
          <div className="p-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/30 flex justify-between items-center">
            <span>Couldn't load messages.</span>
            <button type="button" onClick={() => refetch()} className="font-semibold hover:underline">Retry</button>
          </div>
        )}
        {hasMore && (
          <button type="button" onClick={() => void handleLoadOlder()} disabled={loadingOlder} className="w-full p-2 text-center text-sm text-primary-600 dark:text-primary-400 font-semibold hover:bg-surface-50 dark:hover:bg-surface-700 disabled:opacity-50">
            {loadingOlder ? 'Loading...' : 'Load earlier messages'}
          </button>
        )}
        {loading && messages.length === 0 ? (
          <div className="text-center text-surface-500">Loading...</div>
        ) : messages.length === 0 ? (
          <div className="text-center text-surface-500">
            <p className="font-medium text-surface-900 dark:text-surface-100 mb-1">No messages yet.</p>
            <p className="text-sm">Nothing has been posted in this channel.</p>
          </div>
        ) : (
          messages.map(msg => (
            <div key={msg.id} className="flex gap-3">
              <div className="shrink-0 pt-0.5">
                <AdminAvatar
                  characterAvatarUrl={msg.sender_character_avatar_url}
                  accountAvatarUrl={msg.sender_avatar_url}
                  label={senderLabel(msg)}
                  size="md"
                />
              </div>
              <div className="flex flex-col flex-1 min-w-0 max-w-[85%] items-start">
                <div className="flex items-baseline gap-2 mb-1 flex-wrap">
                  <span className="text-sm font-medium text-surface-900 dark:text-surface-100">{senderLabel(msg)}</span>
                  <span className="text-xs text-surface-500">{formatTimestamp(msg.created_at)}</span>
                  {/* #788: which room the message came from. Main messages have
                      no room, and the read-only view merges every room into one
                      timeline, so the label is the only clue. */}
                  {msg.sub_channel_name && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-300">Room: {msg.sub_channel_name}</span>
                  )}
                  {msg.type !== 'regular' && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-300">{msg.type}</span>
                  )}
                  {msg.npc_name && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200">NPC: {msg.npc_name}</span>
                  )}
                  {msg.whisper_to && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-100 dark:bg-yellow-900 text-yellow-800 dark:text-yellow-200">Whisper</span>
                  )}
                  {msg.is_deleted && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200">Deleted</span>
                  )}
                </div>
                <div className={`w-full px-4 py-2 rounded-2xl ${msg.is_deleted ? 'bg-surface-100 dark:bg-surface-700 text-surface-500 italic border border-surface-200 dark:border-surface-600' : 'bg-surface-100 dark:bg-surface-700 text-surface-900 dark:text-surface-100'}`}>
                  {/* Deleted messages keep their content: user deletes flip
                  is_deleted without clearing content, and this view exists for
                  safety review. The Deleted badge above marks them. */}
                  <div className="prose prose-sm dark:prose-invert max-w-none prose-p:leading-snug prose-p:my-1 break-words">
                    <Markdown components={renderers} urlTransform={urlTransform} spoilers>{msg.content}</Markdown>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
