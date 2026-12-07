import { Avatar } from '../../components/Avatar';
import { SignedImg } from '../../components/SignedImg';
import { ImageViewerModal } from '../../components/ImageViewerModal';
import { PortraitButton } from '../../components/PortraitButton';
import { useState, useRef, useEffect, useMemo, useCallback, memo } from 'react'
import { Markdown } from '../../components/Markdown'
import { linkifyDice, parseDiceNotation, withDiceModifier } from '../dice/parser'
import { getSystemAttributes, clampModifier, getModifierLimits } from '../../game-systems'
import { BottomSheet } from '../../components/BottomSheet'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ReportPromptSheet } from '../../components/ReportPromptSheet'
import { ModifierInput } from '../../components/ModifierInput'
import { EmojiPicker } from './EmojiPicker'
import { proseParchment, proseParchmentBase } from './composerChip'
import { useClickOutside } from '../../hooks/useClickOutside'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import type { ReactionSummary } from './useMessages'
import type { ChatMessage, Member } from './types'
import { isNpcIconUrl } from './npcIcons'
import { MAX_MESSAGE_LENGTH } from '../../constants'
import { scrubSpoilers } from '../../lib/spoilerScrub'

type Message = ChatMessage

type MessageAction = { id: string; label: string; danger?: boolean; onClick: () => void; icon: React.ReactNode }

// Touch-target sizing for message actions (UX audit: minimum ~32-36px targets).
// The touch-target test below asserts these utility strings literally — if the
// sizing changes, update that test on purpose instead of silently following.
const MESSAGE_ACTION_SIZING = {
  /** padding on icon buttons and the ⋯ button */
  padding: 'p-1.5',
  /** icon glyph size */
  icon: 'w-5 h-5',
  /** class hiding the ⋯ button on desktop */
  menuButtonVisibility: 'sm:hidden',
  /** class hiding the hover-icon row on mobile */
  desktopRowVisibility: 'hidden sm:flex',
} as const

// Mobile action overlay (issue #528): the ⋯ button sits out of flow so the
// message column spans the full row width. Both render branches (regular and
// dice-roll) share this exact anchor so every ⋯ lines up in one column down
// the chat — the dice card's own padding is wider, so mirroring it here put
// the dice ⋯ 8px left of the regular one (issue #535). Do not reintroduce a
// per-branch offset; if the anchor changes, the overlay tests must fail.
const MESSAGE_ACTION_OVERLAY = 'absolute right-2 top-2 flex-shrink-0 sm:static'

// Message-body type scale (#528): 17px root × 1.0625 ≈ 18.06px — one step
// above the app baseline so chat reads comfortably. `leading-relaxed` is not
// optional: dropping `text-base` also drops its `line-height: 1.5rem`, which
// would let the prose plugin's unitless line-height (1.714) take over and
// jump line spacing from 25.5px to ~31px. Inline chips (dice, check,
// mention) share MESSAGE_TEXT_SCALE (#541), so a retune moves both and the
// chips can never drift smaller than the message text again.
const MESSAGE_TEXT_SCALE = 'text-[1.0625rem]'
const MESSAGE_BODY_TEXT = `${MESSAGE_TEXT_SCALE} leading-relaxed`
// Chips sit inline inside the body, so they use leading-none: a taller pill
// must not inflate the paragraph's line box.
const MESSAGE_CHIP_TEXT = `${MESSAGE_TEXT_SCALE} leading-none`

interface MessageItemProps {
  message: Message
  currentUserId: string | undefined
  isGM: boolean
  onEdit: (id: string, newContent: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onRollDice?: (notation: string, replyToId?: string, warning?: string, dc?: number | null) => void
  isHighlighted?: boolean
  members?: Member[]
  gameSystem?: string
  reactions?: ReactionSummary[]
  onToggleReaction?: (messageId: string, emoji: string) => void
  onReply?: (message: Message) => void
  onJumpToMessage?: (messageId: string) => void
  onRetry?: (messageId: string) => void
  onRemovePending?: (messageId: string) => void
  onEditCharacter?: () => void
  onReport?: (message: Message, reason: string) => Promise<void>
  isFavorite?: boolean
  onToggleFavorite?: (messageId: string) => void
  // #806: rewind this surface's read mark to just before this message, so it
  // shows up unread in the Lobby and on the room tab once the viewer leaves.
  onMarkUnread?: (message: Message) => void
}

// Plain-text reply-quote snippet. Spoiler content (`||…||`, issue #709)
// collapses first — with code spans split out so a `||` inside code never
// pairs with a spoiler delimiter — so inner `*`/`_`/`[` can't corrupt the
// strips below.
function snippet(text: string): string {
  return scrubSpoilers(text, false)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#]/g, '')
    .trim()
}

function formatTimestamp(createdAt: string): string {
  const d = new Date(createdAt)
  const diffHours = (Date.now() - d.getTime()) / (1000 * 60 * 60)
  return diffHours > 20
    ? d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// Pure link sanitizer; hoisted so ReactMarkdown gets a stable reference.
function urlTransform(url: string): string {
  if (url.startsWith('dice:') || url.startsWith('check:') || url.startsWith('user:')) return url
  // Basic sanitization for other URLs, matching react-markdown defaults roughly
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

// react-markdown percent-encodes the `>=` in success-pool destinations
// (dice:5d6%3E=4), so the click-site notation must be decoded first (#623).
// A hand-crafted malformed `%` must never throw: fall back to the raw slice.
function decodeDiceHref(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

type CheckAdvDis = 'adv' | 'dis' | null

interface CheckDraft {
  ability: string
  dc: number | null
  advDis: CheckAdvDis
  modifier: string
  missing: boolean
}

interface CheckSheetProps {
  draft: CheckDraft
  gameSystem: string
  onModifierChange: (value: string) => void
  onAdvDisChange: (value: CheckAdvDis) => void
  onEditCharacter?: () => void
  onRoll: () => void
  onClose: () => void
}

// Shared Roll/Cancel footer for the check and dice sheets: same primary and
// secondary buttons, so a restyle or touch-target change lands in one place.
function SheetRollActions({ onRoll, onClose }: { onRoll: () => void; onClose: () => void }) {
  return (
    <div className="mt-4 flex space-x-2">
      <button
        type="button"
        onClick={onRoll}
        className="flex-1 flex justify-center py-3 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
      >
        Roll
      </button>
      <button
        type="button"
        onClick={onClose}
        className="flex-1 flex justify-center py-3 border border-surface-300 dark:border-surface-600 rounded-md shadow-sm text-sm font-medium text-surface-700 dark:text-surface-300 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700"
      >
        Cancel
      </button>
    </div>
  )
}

// Styled replacement for the old window.prompt flow when tapping an ability
// check chip: modifier pre-filled from the profile, Adv/Dis toggle, Roll/Cancel.
function CheckSheet({ draft, gameSystem, onModifierChange, onAdvDisChange, onEditCharacter, onRoll, onClose }: CheckSheetProps) {
  const limits = getModifierLimits(gameSystem)
  // Hit-area expansion (UX-1): 44px touch targets without blowing up the
  // segment visuals — the pseudo-element pads the tappable region only.
  const segmentBtn = (selected: boolean) =>
    `relative flex-1 text-xs py-1 rounded transition-colors after:content-[''] after:absolute after:inset-x-0 after:-inset-y-2.5 ${selected ? 'bg-white dark:bg-surface-800 shadow-sm font-medium text-surface-900 dark:text-surface-100' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'}`
  const advBtn = (selected: boolean) =>
    `relative flex-1 text-xs py-1 rounded transition-colors after:content-[''] after:absolute after:inset-x-0 after:-inset-y-2.5 ${selected ? 'bg-green-100 dark:bg-green-900 shadow-sm font-medium text-green-800 dark:text-green-300 border border-green-200 dark:border-green-800' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'}`
  const disBtn = (selected: boolean) =>
    `relative flex-1 text-xs py-1 rounded transition-colors after:content-[''] after:absolute after:inset-x-0 after:-inset-y-2.5 ${selected ? 'bg-red-100 dark:bg-red-900 shadow-sm font-medium text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'}`

  return (
    <BottomSheet title={`Roll ${draft.ability} Check${draft.dc ? ` (DC ${draft.dc})` : ''}`} onClose={onClose}>
      <label htmlFor="check-modifier" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
        Modifier
      </label>
      <ModifierInput attr="check-modifier" value={draft.modifier} onChange={onModifierChange} min={limits.min} max={limits.max} />
      {draft.missing && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
          {draft.ability} modifier missing in your character profile.{' '}
          {onEditCharacter && (
            <button
              type="button"
              onClick={onEditCharacter}
              className="font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              Set it in your character sheet
            </button>
          )}
        </p>
      )}
      <div className="mt-4 flex items-center bg-surface-100 dark:bg-surface-800 p-1 rounded-md">
        <button type="button" onClick={() => onAdvDisChange(null)} className={segmentBtn(draft.advDis === null)}>Normal</button>
        <button type="button" onClick={() => onAdvDisChange('adv')} className={advBtn(draft.advDis === 'adv')}>Adv</button>
        <button type="button" onClick={() => onAdvDisChange('dis')} className={disBtn(draft.advDis === 'dis')}>Dis</button>
      </div>
      <SheetRollActions onRoll={onRoll} onClose={onClose} />
    </BottomSheet>
  )
}

interface DiceModifierSheetProps {
  notation: string
  modifier: string
  onModifierChange: (value: string) => void
  onRoll: () => void
  onClose: () => void
}

// Small replacement for the instant inline roll (#795): a chip click opens this
// sheet so the player can add their own bonus before the server rolls. The
// rebuilt notation belongs to the new roll — the message that prompted it is
// never edited. ADV/DIS stays out: that's the GM's call, not the player's.
function DiceModifierSheet({ notation, modifier, onModifierChange, onRoll, onClose }: DiceModifierSheetProps) {
  return (
    <BottomSheet title={`Roll ${notation}`} onClose={onClose}>
      <label htmlFor="dice-roll-modifier" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
        Modifier
      </label>
      <ModifierInput attr="dice-roll-modifier" value={modifier} onChange={onModifierChange} min={-9999} max={9999} />
      <SheetRollActions onRoll={onRoll} onClose={onClose} />
    </BottomSheet>
  )
}

/**
 * One chat row: avatar, sender name, timestamp, markdown body, reactions,
 * and hover/tap actions. Renders regular, scene, NPC, dice-roll, and system
 * variants. Memoized — re-renders only when this message's own props change.
 */
// Amber star shown next to a favorited message's timestamp (and on dice-roll
// cards), so a favorited post is identifiable without opening its actions.
function FavoriteStar() {
  return (
    <svg data-testid="favorite-star" role="img" aria-label="Favorited" className="w-3.5 h-3.5 self-center text-amber-400 fill-amber-400" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
    </svg>
  )
}

export const MessageItem = memo(function MessageItem({ message, currentUserId, isGM, onEdit, onDelete, onRollDice, isHighlighted, members, gameSystem = 'none', reactions, onToggleReaction, onReply, onJumpToMessage, onRetry, onRemovePending, onEditCharacter, onReport, isFavorite, onToggleFavorite, onMarkUnread }: MessageItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(message.content)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkDraft, setCheckDraft] = useState<CheckDraft | null>(null)
  // Pending inline dice roll (#795): notation plus the modifier field's text.
  const [diceDraft, setDiceDraft] = useState<{ notation: string; modifier: string } | null>(null)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [reactionsOpen, setReactionsOpen] = useState(false)
  // Emoji of the reaction chip whose "who reacted" popover is open (#510).
  const [reactorsFor, setReactorsFor] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  // Image currently open in the fullscreen viewer (issue #458); null = closed.
  const [viewingImage, setViewingImage] = useState<{ src: string; alt: string } | null>(null)
  const itemRef = useRef<HTMLDivElement>(null)

  // Reaction "who reacted" popover dismisses on outside tap/click or Escape
  // (issue #510). The ref wraps the whole chip row so tapping one chip does
  // not dismiss the popover before that chip's own toggle runs.
  const reactionsRowRef = useClickOutside<HTMLDivElement>(() => setReactorsFor(null), reactorsFor !== null)
  useEscapeToClose(() => setReactorsFor(null), reactorsFor !== null)

  // Resolves a reactor's user id to a display name via the channel member list
  // the component already receives; unknown users still get a readable label.
  const reactorName = (userId: string): string =>
    members?.find(m => m.user_id === userId)?.character_name
    || (userId === currentUserId ? 'You' : 'Someone')

  const senderMember = members?.find(m => m.user_id === message.sender_id)
  const senderName = message.npc_name || senderMember?.character_name || message.sender?.display_name
  const replySenderName = message.reply?.sender_id ? members?.find(m => m.user_id === message.reply?.sender_id)?.character_name : undefined

  const systemAttributes = useMemo(() => getSystemAttributes(gameSystem), [gameSystem])

  useEffect(() => {
    if (isHighlighted && itemRef.current) {
      itemRef.current.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
    }
  }, [isHighlighted])

  const isMe = message.sender_id === currentUserId
  const isWhisper = !!message.whisper_to
  const isScene = message.type === 'scene'
  const isSystem = message.type === 'system'
  const isNpc = message.type === 'npc'

  // Check 15 min edit window. Scene messages are GM-authored, so the GM can
  // edit/delete them; the author can also edit/delete within 15 minutes. NPC
  // messages respect the same 15-minute window as regular messages.
  // Clock read lives in an effect, never in render (react/purity). Initial
  // true so mount bails for in-window messages (memo render counts); the
  // timer drops the button exactly at the deadline; the server RLS policy
  // is the real enforcer.
  const [withinEditWindow, setWithinEditWindow] = useState(true)
  useEffect(() => {
    const elapsed = Date.now() - new Date(message.created_at).getTime()
    setWithinEditWindow(elapsed < 15 * 60 * 1000)
    const remaining = 15 * 60 * 1000 - elapsed
    if (!(remaining > 0)) return
    const t = setTimeout(() => setWithinEditWindow(false), remaining)
    return () => clearTimeout(t)
  }, [message.created_at])
  const canEdit = !message.is_deleted && (
    (isMe && withinEditWindow && (message.type === 'regular' || message.type === 'npc')) ||
    (isGM && message.type === 'scene')
  )

  const handleSaveEdit = async () => {
    if (editContent.trim() === message.content) {
      setIsEditing(false)
      return
    }
    setIsSubmitting(true)
    setError(null)
    try {
      await onEdit(message.id, editContent)
      setIsEditing(false)
    } catch (err) {
      console.error('Failed to edit message', err)
      setError('Failed to edit message.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const runDelete = async () => {
    setConfirmDelete(false)
    setIsSubmitting(true)
    setError(null)
    try {
      await onDelete(message.id)
    } catch (err) {
      console.error('Failed to delete message', err)
      setError('Failed to delete message.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleReaction = (emoji: string) => {
    onToggleReaction?.(message.id, emoji)
  }

  // Rolls the pending check from the CheckSheet with the same notation rules
  // as before: kh1/kl1 for adv/dis, clamped modifier, warning kept out of the
  // notation when the profile attribute is missing.
  const rollCheck = () => {
    if (!checkDraft) return
    const { ability, dc, advDis, modifier, missing } = checkDraft
    const parsed = /^-?\d+$/.test(modifier.trim()) ? parseInt(modifier.trim(), 10) : 0
    const finalModifier = clampModifier(gameSystem, parsed)
    const sign = finalModifier >= 0 ? '+' : ''
    const dice = advDis ? `2d20${advDis === 'adv' ? 'kh1' : 'kl1'}` : '1d20'
    const notation = `${dice}${finalModifier !== 0 ? `${sign}${finalModifier}` : ''}`
    const warning = missing ? `*⚠️ Missing ${ability} modifier in character profile. Result may require manual math if not entered correctly.*` : ''
    onRollDice?.(notation, message.id, warning || undefined, dc ?? undefined)
    setCheckDraft(null)
  }

  const handleEditCharacter = () => {
    setCheckDraft(null)
    onEditCharacter?.()
  }

  // Chip click opens the modifier sheet for summed rolls; pool and success
  // rolls carry no modifier (the parser rejects one), so they stay one tap.
  const openDiceSheet = useCallback((notation: string) => {
    if (!onRollDice) return
    // Validate at the click site: a hand-crafted `dice:` href with invalid
    // notation would otherwise mint a misleading "Rolling" bubble before the
    // server rejects it.
    const parsed = parseDiceNotation(notation)
    if (!parsed) return
    if (parsed.mode !== 'sum') {
      onRollDice(notation, message.id)
      return
    }
    setDiceDraft({ notation, modifier: String(parsed.modifier) })
  }, [onRollDice, message.id])

  // Rolls the sheet's notation with the player's modifier — replacing the one
  // the GM wrote, never stacking on it. The field rejects malformed text as it
  // is typed; an empty field (or a lone minus) means no modifier, and the
  // ±9999 clamp stays as a guard. An invalid rebuild keeps the sheet open.
  const rollDiceWithModifier = () => {
    if (!diceDraft || !onRollDice) return
    const entered = /^-?\d+$/.test(diceDraft.modifier.trim()) ? parseInt(diceDraft.modifier.trim(), 10) : 0
    const modifier = Math.min(9999, Math.max(-9999, entered))
    const notation = withDiceModifier(diceDraft.notation, modifier)
    if (!parseDiceNotation(notation)) return
    onRollDice(notation, message.id)
    setDiceDraft(null)
  }

  // Submits the report reason collected by the report sheet. Empty reasons are
  // rejected before any insert; the parent owns the insert, toasts and error
  // surface — the sheet closes only on success so a failure can be retried.
  const submitReport = async (reason: string) => {
    if (!reason.trim()) return
    try {
      await onReport?.(message, reason)
      setReportOpen(false)
    } catch {
      // Parent already toasted the failure.
    }
  }

  // Recreate renderers only when the values the closures capture change, so
  // local re-renders (e.g. editing) don't hand ReactMarkdown a new `components`
  // reference and force a markdown re-parse.
  const renderers = useMemo(() => ({
    a: ({ node: _node, href, children, ...props }: React.ComponentProps<'a'> & { node?: unknown }) => {
      if (href?.startsWith('dice:')) {
        const notation = decodeDiceHref(href.slice(5))
        return (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              openDiceSheet(notation)
            }}
            className={`inline-flex items-center px-2 py-0.5 rounded ${MESSAGE_CHIP_TEXT} font-medium bg-primary-100 dark:bg-primary-900 text-primary-800 dark:text-primary-200 hover:bg-primary-200 dark:hover:bg-primary-800 transition-colors cursor-pointer border border-primary-200 dark:border-primary-800 shadow-sm`}
            title={`Roll ${notation}`}
          >
            <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="16" height="16" rx="3" strokeWidth={2} /><circle cx="8" cy="8" r="2" fill="currentColor" /><circle cx="16" cy="8" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="8" cy="16" r="2" fill="currentColor" /><circle cx="16" cy="16" r="2" fill="currentColor" /></svg>
            {children}
          </button>
        )
      }
      if (href?.startsWith('check:')) {
        const [ability, ...rest]: string[] = href.slice(6).split(':')
        const dcSegment = rest.find(s => /^\d+$/.test(s))
        const advSegment = rest.find(s => s === 'adv' || s === 'dis')
        const dc = dcSegment ? parseInt(dcSegment, 10) : null
        const advDis = advSegment || null
        return (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              // Pre-fill the sheet from the profile; a missing (or unknown)
              // ability attribute falls back to 0 and flags the missing state.
              const myMember = members?.find(m => m.user_id === currentUserId)
              const attrValue = systemAttributes.includes(ability)
                ? myMember?.attributes?.[ability]
                : undefined
              // Only flag missing (link + roll warning) when the ability is a
              // real system attribute that the profile lacks, matching the
              // old prompt flow's warning behavior.
              setCheckDraft({
                ability,
                dc,
                advDis,
                modifier: typeof attrValue === 'number' ? String(attrValue) : '0',
                missing: systemAttributes.includes(ability) && typeof attrValue !== 'number',
              })
            }}
            className={`inline-flex items-center px-2 py-0.5 rounded ${MESSAGE_CHIP_TEXT} font-medium bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-800 transition-colors cursor-pointer border border-amber-200 dark:border-amber-800 shadow-sm`}
            title={`Roll ${ability} Check${dc ? ` (DC ${dc})` : ''}${advDis ? ` with ${advDis === 'adv' ? 'Advantage' : 'Disadvantage'}` : ''}`}
          >
            <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
            {children}
          </button>
        )
      }
      if (href?.startsWith('user:')) {
        return (
          <span className={`inline-flex items-center px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-medium ${MESSAGE_CHIP_TEXT} font-sans border border-primary-100 dark:border-primary-900`}>
            {children}
          </span>
        )
      }
      return <a href={href} {...props} target="_blank" rel="noopener noreferrer">{children}</a>
    },
img: ({ node: _node, src, alt, ...props }: React.ComponentProps<'img'> & { node?: unknown }) => {
      return (
        <button
          type="button"
          onClick={() => src && setViewingImage({ src, alt: alt || 'Image' })}
          className="block cursor-zoom-in"
          aria-label={`View ${alt || 'Image'} fullscreen`}
        >
          <SignedImg
            src={src}
            alt={alt || "Image"}
            className="max-w-full h-auto rounded-lg shadow-sm my-2 object-contain max-h-96"
            loading="lazy"
            referrerPolicy="no-referrer"
            reserveBox
            {...props}
          />
        </button>
      )
    }
  }), [onRollDice, systemAttributes, members, currentUserId, message.id, openDiceSheet])

  // Per-message actions, gated by role/edit-window. Rendered as hover icons on
  // desktop and collapsed behind a single "…" button opening a sheet on mobile,
  // so touch users get one large target instead of several tiny ones.
  const actions = useMemo(() => {
    const list: MessageAction[] = []
    // Favorite is per-user and works on any real message, including dice
    // rolls; system messages carry no content worth finding later. A deleted
    // message can no longer be favorited, but an existing favorite must still
    // be removable or it would be stuck in the Favorites filter.
    const favoriteAction: MessageAction | null = onToggleFavorite && !message.pending && (!message.is_deleted || isFavorite) && !isSystem ? {
      id: 'favorite', label: isFavorite ? 'Unfavorite' : 'Favorite', onClick: () => onToggleFavorite(message.id),
      icon: (
        <svg className={MESSAGE_ACTION_SIZING.icon} viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
        </svg>
      ),
    } : null
    const reactionsAction: MessageAction | null = onToggleReaction && !message.pending && !message.is_deleted ? {
      id: 'reactions', label: 'Reactions', onClick: () => setReactionsOpen(true),
      icon: (
        <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    } : null
    // Dice rolls support reactions and favorites only (#524) — no
    // reply/edit/delete/report.
    if (message.type === 'dice_roll') {
      return [
        ...(favoriteAction ? [favoriteAction] : []),
        ...(reactionsAction ? [reactionsAction] : []),
      ]
    }
    // Reply targets the live message; a deleted one offers nothing to quote.
    if (onReply && !message.is_deleted) {
      list.push({
        id: 'reply', label: 'Reply', onClick: () => onReply(message),
        icon: <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>,
      })
    }
    // #806: only someone else's real message can be unread — the counters
    // exclude own messages, and system notices never carry an unread state.
    // NPC posts have no sender, so they are excluded by `message.sender_id`.
    if (onMarkUnread && !isMe && message.sender_id && !message.pending && !message.is_deleted && !isSystem) {
      list.push({
        id: 'unread', label: 'Mark as unread', onClick: () => onMarkUnread(message),
        icon: <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>,
      })
    }
    if (favoriteAction) {
      list.push(favoriteAction)
    }
    if (canEdit) {
      list.push({
        id: 'edit', label: 'Edit', onClick: () => setIsEditing(true),
        icon: <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>,
      })
    }
    if (!message.is_deleted && (canEdit || isGM)) {
      list.push({
        id: 'delete', label: 'Delete', danger: true, onClick: () => setConfirmDelete(true),
        icon: <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>,
      })
    }
    if (reactionsAction && !isScene && !isSystem) {
      list.push(reactionsAction)
    }
    // Report another player (#467): only real, non-pending messages from
    // someone else. NPC messages have no sender_id, so they're auto-hidden.
    // Deleted messages stay reportable (post-then-delete abuse) and end up
    // alone on the action row — for them the row renders report-only.
    if (onReport && !isMe && message.sender_id && !message.pending && !isSystem) {
      list.push({
        id: 'report', label: 'Report', danger: true, onClick: () => setReportOpen(true),
        icon: <svg className={MESSAGE_ACTION_SIZING.icon} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" /></svg>,
      })
    }
    return list
  }, [onReply, canEdit, isGM, isScene, isSystem, onToggleReaction, message, isMe, onReport, onToggleFavorite, isFavorite, onMarkUnread])

  const actionIconClass = (danger?: boolean) =>
    `${MESSAGE_ACTION_SIZING.padding} rounded transition-colors text-surface-400 dark:text-surface-400 ${danger ? 'hover:text-red-600 dark:hover:text-red-400' : 'hover:text-primary-600 dark:hover:text-primary-400'}`

  const actionIcons = actions.map(a => (
    <button key={a.id} type="button" onClick={a.onClick} aria-label={a.label} title={a.label} className={actionIconClass(a.danger)}>
      {a.icon}
    </button>
  ))

  const mobileMenuButton = (
    <button
      type="button"
      onClick={() => setActionsOpen(true)}
      aria-label="Message actions"
      title="Message actions"
      className={`${MESSAGE_ACTION_SIZING.menuButtonVisibility} ${MESSAGE_ACTION_SIZING.padding} rounded transition-colors text-surface-400 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400`}
    >
      <svg className={MESSAGE_ACTION_SIZING.icon} fill="currentColor" viewBox="0 0 24 24">
        <circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" />
      </svg>
    </button>
  )

  const actionsSheet = actionsOpen && actions.length > 0 ? (
    <BottomSheet title="Message actions" onClose={() => setActionsOpen(false)}>
      <div className="flex flex-col gap-1">
        {actions.map(a => (
          <button
            key={a.id}
            type="button"
            onClick={() => { setActionsOpen(false); a.onClick() }}
            className={`w-full text-left px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${a.danger ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950' : 'text-surface-700 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-700'}`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </BottomSheet>
  ) : null

  const diceSheet = diceDraft ? (
    <DiceModifierSheet
      notation={diceDraft.notation}
      modifier={diceDraft.modifier}
      onModifierChange={(value) => {
        // Reject what the grammar can't express as it is typed (letters,
        // exponents, double signs, a fifth digit) instead of rolling a
        // different modifier than the field showed.
        if (!/^-?\d{0,4}$/.test(value)) return
        setDiceDraft(d => d ? { ...d, modifier: value } : d)
      }}
      onRoll={rollDiceWithModifier}
      onClose={() => setDiceDraft(null)}
    />
  ) : null

  const deleteConfirmDialog = confirmDelete ? (
    <ConfirmDialog
      title="Delete message?"
      description="This removes the message for everyone and can't be undone."
      onConfirm={runDelete}
      onClose={() => setConfirmDelete(false)}
    />
  ) : null

  // 1000 = abuse_reports.reason DB cap; enforced at input via maxLength.
  const reportSheet = reportOpen && onReport ? (
    <ReportPromptSheet
      title="Report this message"
      label="Why are you reporting this message?"
      maxLength={1000}
      placeholder="Describe the problem"
      confirmLabel="Submit report"
      onConfirm={submitReport}
      onClose={() => setReportOpen(false)}
      consequence={
        <>
          Reports go to the server admin. Accounts that break the Acceptable Use Policy can be suspended or terminated — see{' '}
          <a
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary-600 dark:text-primary-400 hover:underline focus:outline-none focus:ring-2 focus:ring-primary-500 rounded"
          >
            the Terms
          </a>
          . We review reports in good faith, but we can&apos;t promise a reply within a set timeframe.
        </>
      }
      consentLabel="I understand this report goes to the server admin and can lead to an account being suspended."
      learnMore={
        <>
          <p>A report can&apos;t be withdrawn once it&apos;s sent.</p>
          {isGM && (
            <p>Reporting does not remove the player from this game. To remove them, use Kick Player or Block Player in the member list.</p>
          )}
          <a
            href="/help/messages#reporting-a-message"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium text-primary-600 dark:text-primary-400 hover:underline focus:outline-none focus:ring-2 focus:ring-primary-500 rounded"
          >
            Read more in Help
          </a>
        </>
      }
    />
  ) : null

  // Shared by both render branches that use `renderers` (regular and scene) —
  // the img renderer sets viewingImage in either, so both must show the modal.
  const imageViewer = viewingImage ? (
    <ImageViewerModal
      src={viewingImage.src}
      alt={viewingImage.alt}
      onClose={() => setViewingImage(null)}
    />
  ) : null

  const replyBlock = message.reply?.id ? (
    <button
      type="button"
      onClick={() => onJumpToMessage?.(message.reply!.id)}
      disabled={!onJumpToMessage}
      className="mt-1 w-full text-left px-2 py-1.5 rounded-md bg-surface-50 dark:bg-surface-900 border-l-2 border-primary-300 dark:border-primary-700 hover:bg-primary-50 dark:hover:bg-primary-950 transition-colors"
    >
      <span className="text-xs font-medium text-primary-700 dark:text-primary-300">
        Replying to {replySenderName || 'someone'}
      </span>
      <span className="block text-xs text-surface-500 dark:text-surface-400 truncate">
        {message.reply!.is_deleted ? 'This message was deleted.' : snippet(message.reply!.content) || '(no text)'}
      </span>
    </button>
  ) : null

  const reactionsRow = reactions && reactions.length > 0 ? (
    <div ref={reactionsRowRef} className="flex flex-wrap gap-1">
      {reactions.map(r => (
        <div key={r.emoji} className="relative">
          <button
            type="button"
            onClick={() => setReactorsFor(prev => (prev === r.emoji ? null : r.emoji))}
            className={`relative inline-flex min-w-11 items-center justify-center px-1.5 py-0.5 rounded-full text-xs border transition-colors after:content-[''] after:absolute after:inset-x-1 after:-inset-y-3 ${r.hasReacted ? 'bg-primary-100 dark:bg-primary-900 border-primary-300 dark:border-primary-700 text-primary-700 dark:text-primary-300' : 'bg-surface-50 dark:bg-surface-800 border-surface-200 dark:border-surface-700 text-surface-600 dark:text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-700'}`}
            aria-label={`Reaction ${r.emoji}, ${r.count}. Show who reacted`}
            aria-haspopup="true"
            aria-expanded={reactorsFor === r.emoji}
            title={r.userIds.map(reactorName).join(', ')}
          >
            <span className="mr-0.5">{r.emoji}</span>
            <span>{r.count}</span>
          </button>
          {/* Who-reacted popover. Anchored above the chip; reacting itself stays
              in the Reactions menu (issue #510). */}
          {reactorsFor === r.emoji && (
            <div
              role="group"
              aria-label={`People who reacted ${r.emoji}`}
              className="absolute bottom-full mb-1 left-0 z-20 min-w-max max-w-[16rem] rounded-lg border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-800 shadow-xl px-3 py-2"
            >
              <p className="text-xs font-medium text-surface-500 dark:text-surface-400 mb-1">{r.emoji} {r.count}</p>
              <ul className="space-y-0.5">
                {r.userIds.map(id => (
                  <li key={id} className="text-xs text-surface-800 dark:text-surface-200 truncate">{reactorName(id)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ))}
    </div>
  ) : null

  // Only opened on demand via the "Reactions" message action — no persistent
  // smiley trigger (issue #382).
  const reactionPicker = onToggleReaction && !message.pending && reactionsOpen ? (
    <EmojiPicker open onOpenChange={setReactionsOpen} onPick={handleToggleReaction} />
  ) : null

  const pendingOverlay = message.pending && !message.error ? (
    <div className="absolute inset-0 bg-white/50 dark:bg-surface-900/50 flex items-center justify-center rounded-lg z-10 pointer-events-none">
      <div className="w-4 h-4 border-2 border-primary-600 border-t-transparent rounded-full animate-spin"></div>
    </div>
  ) : null

  const errorOverlay = message.error ? (
    <div className="mt-2 text-sm">
      <div className="text-red-600 dark:text-red-400 font-medium mb-1">Failed to send: {message.error}</div>
      <div className="flex space-x-3">
        <button type="button" onClick={() => onRetry?.(message.id)} className="text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300 font-semibold">Retry</button>
        <button type="button" onClick={() => onRemovePending?.(message.id)} className="text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-300">Remove</button>
      </div>
    </div>
  ) : null

  if (isSystem) {
    return (
      <div ref={itemRef} className={`relative flex justify-center my-1 transition-colors duration-1000 ${isHighlighted ? 'bg-yellow-100 dark:bg-yellow-900 rounded-lg p-2' : ''} ${message.pending ? 'opacity-60' : ''}`}>
        {pendingOverlay}
        <div className="bg-surface-100 dark:bg-surface-800 text-surface-500 dark:text-surface-400 text-xs px-3 py-1 rounded-full">
          {message.content}
        </div>
        {errorOverlay}
      </div>
    )
  }

  if (isScene) {
    // #806: the closing-paragraph emphasis is the GM's choice per scene. Strict
    // `=== false` so rows without the flag (older payloads, cached rows) keep
    // the styling they have always had.
    const sceneProse = message.emphasize_last_paragraph === false ? proseParchmentBase : proseParchment
    return (
      <div ref={itemRef} className={`relative my-3 px-4 py-6 bg-parchment dark:bg-parchment-dark border-y-2 border-parchment-border dark:border-parchment-border-dark shadow-sm flex flex-col items-center transition-colors duration-1000 ${isHighlighted ? 'ring-4 ring-yellow-400 ring-offset-2' : ''} ${message.pending ? 'opacity-60' : ''}`}>
        {pendingOverlay}
        <div className={sceneProse}>
          {isEditing ? (
            <div className="mt-2 text-left">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                maxLength={MAX_MESSAGE_LENGTH}
                className="bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm p-2 border"
                rows={3}
              />
              <div className="mt-2 flex space-x-2">
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isSubmitting || !editContent.trim()}
                  className="px-3 py-1 bg-primary-600 text-white text-xs rounded hover:bg-primary-700 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  disabled={isSubmitting}
                  className="px-3 py-1 bg-surface-200 dark:bg-surface-700 text-surface-700 dark:text-surface-300 text-xs rounded hover:bg-surface-300 dark:hover:bg-surface-600"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <Markdown breaks spoilers components={renderers} urlTransform={urlTransform}>{linkifyDice(message.content, systemAttributes)}</Markdown>
          )}
          {error && <div className="text-red-500 dark:text-red-400 text-xs mt-1">{error}</div>}
          {errorOverlay}
        </div>
        {checkDraft && (
          <CheckSheet
            draft={checkDraft}
            gameSystem={gameSystem}
            onModifierChange={(value) => setCheckDraft(d => d ? { ...d, modifier: value } : d)}
            onAdvDisChange={(value) => setCheckDraft(d => d ? { ...d, advDis: value } : d)}
            onEditCharacter={onEditCharacter ? handleEditCharacter : undefined}
            onRoll={rollCheck}
            onClose={() => setCheckDraft(null)}
          />
        )}
        {diceSheet}
        {!message.pending && !isEditing && actions.length > 0 && (
          <div className="flex-shrink-0 flex items-center gap-1 mt-3">
            <div className={`${MESSAGE_ACTION_SIZING.desktopRowVisibility} items-center gap-1`}>{actionIcons}</div>
            {mobileMenuButton}
          </div>
        )}
        {actionsSheet}
        {deleteConfirmDialog}
        {reportSheet}
        {imageViewer}
      </div>
    )
  }

  if (message.type === 'dice_roll') {
    const isSuccess = message.roll_success === true
    const isFailure = message.roll_success === false
    const tone = isSuccess ? {
      container: 'bg-green-50 dark:bg-green-950 border-green-100 dark:border-green-900',
      icon: 'bg-green-200 dark:bg-green-800 text-green-700 dark:text-green-400',
      label: 'text-green-800 dark:text-green-300',
    } : isFailure ? {
      container: 'bg-red-50 dark:bg-red-950 border-red-100 dark:border-red-900',
      icon: 'bg-red-200 dark:bg-red-800 text-red-700 dark:text-red-400',
      label: 'text-red-800 dark:text-red-300',
    } : {
      container: 'bg-primary-50 dark:bg-primary-950 border-primary-100 dark:border-primary-900',
      icon: 'bg-primary-200 dark:bg-primary-800 text-primary-700 dark:text-primary-300',
      label: 'text-primary-800 dark:text-primary-200',
    }
    return (
      <div ref={itemRef} className={`relative group flex items-center space-x-3 my-1 px-4 ${tone.container} py-3 rounded-lg border shadow-sm mx-auto max-w-none sm:max-w-lg transition-all duration-1000 ${isHighlighted ? 'ring-4 ring-yellow-400 ring-offset-2 scale-[1.02]' : ''} ${message.pending ? 'opacity-60' : ''}`}>
        {pendingOverlay}
        <div className={`flex-shrink-0 ${tone.icon} p-2 rounded-full`}>
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <rect x="4" y="4" width="16" height="16" rx="3" strokeWidth={2} />
            <circle cx="8" cy="8" r="2" fill="currentColor" />
            <circle cx="16" cy="8" r="2" fill="currentColor" />
            <circle cx="12" cy="12" r="2" fill="currentColor" />
            <circle cx="8" cy="16" r="2" fill="currentColor" />
            <circle cx="16" cy="16" r="2" fill="currentColor" />
          </svg>
        </div>
        <div className="flex-1 min-w-0 flex flex-col">
          {replyBlock}
          <div className="flex items-center gap-2 pr-8 sm:pr-0">
            <span className={`text-xs font-semibold ${tone.label} tracking-wide uppercase`}>
              {senderName} rolled dice
            </span>
            {message.roll_dc != null && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300">
                DC {message.roll_dc}
              </span>
            )}
            {typeof message.roll_success === 'boolean' && (
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase ${isSuccess ? 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-300' : 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-300'}`}>
                {isSuccess ? 'Success' : 'Failure'}
              </span>
            )}
            {isFavorite && <FavoriteStar />}
          </div>
          <div className={`prose prose-sm prose-chat dark:prose-invert max-w-none text-surface-900 dark:text-surface-100 ${MESSAGE_BODY_TEXT} [&_code]:rounded [&_code]:border [&_code]:border-surface-300 [&_code]:bg-surface-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:font-semibold [&_code]:text-[0.9em] [&_code]:text-surface-900 [&_code]:before:content-none [&_code]:after:content-none dark:[&_code]:border-surface-600 dark:[&_code]:bg-surface-800 dark:[&_code]:text-surface-100`}>
            <Markdown breaks spoilers>{message.content}</Markdown>
          </div>
          {errorOverlay}
          {!message.is_deleted && !message.pending && (
            <div className="mt-3 flex items-center gap-0.5">
              {reactionsRow}
              {reactionPicker}
            </div>
          )}
        </div>
        {!message.pending && actions.length > 0 && (
          // Mobile overlay (#528): out of flow so the dice body spans the
          // full card width. Shares MESSAGE_ACTION_OVERLAY with the regular
          // branch (#535) so the ⋯ sits in the same column down the chat.
          // The dice card's own padding (px-4/py-3) is wider — mirroring it
          // here is what pushed the dice ⋯ 8px left of the regular one, so
          // don't. The card stays full-bleed below sm (max-w-none) precisely
          // so both branches share the containing-block width at every
          // mobile width; sm+ restores the centred max-w-lg card. pr-8 on
          // the label row reserves the 32px button. sm:static keeps the
          // desktop icon row in flow. Measured @360px against the new
          // anchor: the ⋯ right edge lands 1px left of the regular rows'
          // (the card's 1px border — the overlay anchors to the padding
          // box), and the label text clears the button by ~8px. The button
          // does overlap the top band of the body block, as before, only
          // less (the old anchor sat 4px lower and 8px deeper), so don't
          // move this anchor without re-measuring @360px, including a
          // reply-snippet card.
          <div className={MESSAGE_ACTION_OVERLAY}>
            <div className={`${MESSAGE_ACTION_SIZING.desktopRowVisibility} opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity items-center`}>
              {actionIcons}
            </div>
            {mobileMenuButton}
          </div>
        )}
        {actionsSheet}
      </div>
    )
  }

  return (
    <div ref={itemRef} className={`relative group flex items-start space-x-3 my-1 px-2 py-2 sm:px-3 transition-all duration-1000 ${isWhisper ? 'bg-purple-50 dark:bg-purple-950 rounded-lg border border-purple-100 dark:border-purple-900' : ''} ${isNpc ? 'bg-parchment dark:bg-parchment-dark rounded-lg border border-parchment-border dark:border-parchment-border-dark' : ''} ${isHighlighted ? 'bg-yellow-50 dark:bg-yellow-950 ring-2 ring-yellow-400 rounded-lg' : ''} ${message.pending ? 'opacity-60' : ''}`}>
      {pendingOverlay}
      <div className="flex-shrink-0">
        {isNpc ? (
          message.npc_avatar_url ? (
            <PortraitButton
              src={message.npc_avatar_url}
              alt={`${message.npc_name || 'NPC'}'s portrait`}
              className="flex-shrink-0"
              // game-icons are black SVGs; the viewer is always black, so
              // flip them the same way the inline avatar does.
              imageClassName={isNpcIconUrl(message.npc_avatar_url) ? 'invert' : undefined}
            >
              <Avatar className={`h-10 w-10 rounded-full flex-shrink-0 ${isNpcIconUrl(message.npc_avatar_url) ? 'dark:invert' : ''}`} src={message.npc_avatar_url} alt="" referrerPolicy="no-referrer" />
            </PortraitButton>
          ) : (
            <div className="h-10 w-10 rounded-full bg-parchment-border dark:bg-parchment-border-dark flex items-center justify-center text-parchment-ink dark:text-parchment-ink-dark font-serif">
              {message.npc_name?.[0]?.toUpperCase() || '?'}
            </div>
          )
        ) : senderMember?.character_avatar_url ? (
          // Per-channel character portrait (#743): it replaces the account
          // picture for this channel only.
          <PortraitButton
            src={senderMember.character_avatar_url}
            alt={`${senderName || 'Player'}'s portrait`}
            className="flex-shrink-0"
          >
            <Avatar className="h-10 w-10 rounded-full flex-shrink-0" src={senderMember.character_avatar_url} alt="" referrerPolicy="no-referrer" />
          </PortraitButton>
        ) : message.sender?.avatar_url ? (
          <PortraitButton
            src={message.sender.avatar_url}
            alt={`${senderName || 'Player'}'s portrait`}
            className="flex-shrink-0"
          >
            <Avatar className="h-10 w-10 rounded-full flex-shrink-0" src={message.sender.avatar_url} alt="" referrerPolicy="no-referrer" />
          </PortraitButton>
        ) : (
          <div className="h-10 w-10 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center text-primary-500 dark:text-primary-400">
            {senderName?.[0]?.toUpperCase() || '?'}
          </div>
        )}
      </div>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline space-x-2 pr-8 sm:pr-0">
          <span className={`text-sm font-medium ${isNpc ? 'font-serif text-parchment-ink-strong dark:text-parchment-ink-strong-dark' : 'text-surface-900 dark:text-surface-100'}`}>
            {senderName}
          </span>
          <span className="text-xs text-surface-500 dark:text-surface-400">
            {formatTimestamp(message.created_at)}
          </span>
          {isFavorite && <FavoriteStar />}
          {isWhisper && (
            <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
              Whisper to {message.whisper_to === currentUserId ? 'You' : message.whisper_target?.display_name}
            </span>
          )}
          {message.is_edited && !message.is_deleted && (
            <span className="text-xs text-surface-400 dark:text-surface-400 italic">(edited)</span>
          )}
        </div>

        {replyBlock}

        <div className={`mt-1 ${MESSAGE_BODY_TEXT} text-surface-800 dark:text-surface-200 prose prose-sm prose-chat prose-indigo dark:prose-invert max-w-none break-words ${isNpc ? 'font-serif text-parchment-ink dark:text-parchment-ink-dark prose-p:text-parchment-ink dark:prose-p:text-parchment-ink-dark prose-a:text-parchment-ink-strong dark:prose-a:text-parchment-ink-strong-dark prose-strong:text-parchment-ink-strong dark:prose-strong:text-parchment-ink-strong-dark' : ''}`}>
          {message.is_deleted ? (
            <span className="text-surface-400 dark:text-surface-400 italic">This message was deleted.</span>
          ) : isEditing ? (
            <div className="mt-2">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                maxLength={MAX_MESSAGE_LENGTH}
                className="bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm p-2 border"
                rows={3}
              />
              <div className="mt-2 flex space-x-2">
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isSubmitting || !editContent.trim()}
                  className="px-3 py-1 bg-primary-600 text-white text-xs rounded hover:bg-primary-700 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  disabled={isSubmitting}
                  className="px-3 py-1 bg-surface-200 dark:bg-surface-700 text-surface-700 dark:text-surface-300 text-xs rounded hover:bg-surface-300 dark:hover:bg-surface-600"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <Markdown breaks spoilers components={renderers} urlTransform={urlTransform}>{linkifyDice(message.content, systemAttributes)}</Markdown>
          )}
          {error && <div className="text-red-500 dark:text-red-400 text-xs mt-1">{error}</div>}
          {errorOverlay}
        </div>
        {checkDraft && (
          <CheckSheet
            draft={checkDraft}
            gameSystem={gameSystem}
            onModifierChange={(value) => setCheckDraft(d => d ? { ...d, modifier: value } : d)}
            onAdvDisChange={(value) => setCheckDraft(d => d ? { ...d, advDis: value } : d)}
            onEditCharacter={onEditCharacter ? handleEditCharacter : undefined}
            onRoll={rollCheck}
            onClose={() => setCheckDraft(null)}
          />
        )}
        {diceSheet}

        {!message.is_deleted && !message.pending && !isEditing && (
          <div className="mt-3 flex items-center gap-0.5">
            {reactionsRow}
            {reactionPicker}
          </div>
        )}
      </div>

      {!message.pending && !isEditing && actions.length > 0 && (
        // Mobile overlay (#528): out of flow so the text column spans the
        // full row width. Shares MESSAGE_ACTION_OVERLAY with the dice
        // branch (#535) so the ⋯ sits in the same column down the chat.
        // top-2/right-2 mirror the row's py-2/px-2; pr-8 on the meta line
        // reserves the 32px button. sm:static keeps the desktop icon row
        // in flow.
        <div className={MESSAGE_ACTION_OVERLAY}>
          <div className={`${MESSAGE_ACTION_SIZING.desktopRowVisibility} opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity items-center`}>
            {actionIcons}
          </div>
          {mobileMenuButton}
        </div>
      )}
      {actionsSheet}
      {deleteConfirmDialog}
      {reportSheet}
      {imageViewer}
    </div>
  )
})
