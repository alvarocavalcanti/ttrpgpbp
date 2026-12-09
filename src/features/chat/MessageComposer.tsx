import { Avatar } from '../../components/Avatar';
import { useState, useRef, useEffect, useId, useCallback, useImperativeHandle, forwardRef } from 'react'
import type { Database } from '../../types/database'
import type { MessageSendPayload } from './types'
import { linkifyMentions } from './mentions'
import { randomNpcIconUrl, isNpcIconUrl } from './npcIcons'
import { IconPicker } from './IconPicker'
import { Menu } from '../../components/Menu'
import { BottomSheet } from '../../components/BottomSheet'
import { useImageUpload } from '../../hooks/useImageUpload'
import { useToast } from '../../contexts/ToastContext'
import { SignedImg } from '../../components/SignedImg'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useClickOutside } from '../../hooks/useClickOutside'
import { MAX_MESSAGE_LENGTH, MAX_NPC_NAME_LENGTH } from '../../constants'
import { chipBase, chipIdle, chipActive } from './composerChip'
import { safeGetItem, safeSetItem, safeRemoveItem } from '../../lib/safeStorage'
import { lastInputWasMouse } from '../../lib/inputModality'
import { MarkdownToolbar } from './MarkdownToolbar'
import { applyMarkdownFormat, type MarkdownFormat } from './markdownFormat'
import { markdownAutoPair } from './markdownAutoPair'

type ChannelMember = Database['public']['Tables']['channel_members']['Row'] & {
  profile?: { display_name: string | null; avatar_url: string | null }
}
type Npc = Database['public']['Tables']['channel_npcs']['Row']

export interface ReplyTarget {
  id: string
  content: string
  senderName: string | null
}

// Main (and any caller that omits capabilities) allows everything.
const ALL_CAPABILITIES = { allow_dice: true, allow_scenes: true, allow_npc: true, allow_whispers: true }

// How tall the message box grows before it starts scrolling (#722).
const MAX_COMPOSER_HEIGHT = 150

interface MessageComposerProps {
  channelId?: string
  // Active room (#621), null for Main. Drives the draft key, the placeholder
  // and the room-scoped hide of image uploads.
  subChannelId?: string | null
  roomName?: string
  // Per-room capability flags (#621 Phase 2). Main passes the all-true default,
  // so a disallowed control is hidden only inside a room that turns it off.
  capabilities?: { allow_dice: boolean; allow_scenes: boolean; allow_npc: boolean; allow_whispers: boolean }
  isGM: boolean
  members: ChannelMember[]
  npcs?: Npc[]
  onSendMessage: (
    payload: { content: string, type: 'regular' | 'scene' | 'npc', whisper_to?: string, active_player_ids?: string[], reply_to?: string, npc_name?: string, npc_avatar_url?: string, emphasize_last_paragraph?: boolean },
    options?: { clientRequestId?: string },
  ) => Promise<{ status: 'sent' | 'unconfirmed'; clientRequestId: string } | void>
  replyTo?: ReplyTarget | null
  onCancelReply?: () => void
  onXCard?: () => void
}

// Imperative surface for the Channel Media panel (#465): the GM picks images
// in a panel that lives in ChannelView and asks the composer to insert their
// markdown at the cursor, without lifting the composer's draft state up.
export interface MessageComposerHandle {
  insertImages: (paths: string[]) => void
  // Whisper shortcut from the player list (#632): queues the recipient and
  // focuses the box without opening the whisper picker.
  startWhisper: (userId: string) => void
}

export const MessageComposer = forwardRef<MessageComposerHandle, MessageComposerProps>(function MessageComposer({ channelId, subChannelId = null, roomName, capabilities = ALL_CAPABILITIES, isGM, members, npcs = [], onSendMessage, replyTo, onCancelReply, onXCard }: MessageComposerProps, ref) {
  const [content, setContent] = useState('')
  const [isScene, setIsScene] = useState(false)
  // Scene-only (#806): the closing paragraph is emphasized unless the GM says
  // otherwise. Resets to on whenever Scene mode ends, so the next scene never
  // inherits a stale choice.
  const [emphasizeLast, setEmphasizeLast] = useState(true)

  // Draft is scoped to the room: without the room suffix, text typed in one
  // room would bleed into another and be silently lost on switch (#621). Main
  // keeps the legacy key without the room suffix so drafts saved before rooms
  // survive.
  const draftKey = channelId ? `composer_draft_${channelId}${subChannelId ? `_${subChannelId}` : ''}` : null

  // Latest content for the save-on-leave cleanup below, which must persist
  // the text belonging to the key being left — a closure would see stale
  // content (typing doesn't re-run a [draftKey] effect). Synced in a
  // committed effect, not render (React Doctor no-ref-current-in-render):
  // cleanups run after the last commit, so the ref already holds the final
  // content when a key change or unmount persists it. Declared before the
  // restore effect so this commit's sync runs before its re-stamp.
  const contentRef = useRef(content)
  useEffect(() => {
    contentRef.current = content
  }, [content])

  // The draft the composer currently owns. Async work started in one room (an
  // upload, a send) compares against it so it can never write into the room the
  // player has since switched to (#765).
  const draftKeyRef = useRef(draftKey)

  useEffect(() => {
    // Restore: bring this channel's draft into the composer. From this point
    // the content that "belongs" to this key is the saved draft (or empty) —
    // the ref is re-stamped so a mid-switch unmount persists the right value.
    draftKeyRef.current = draftKey
    if (draftKey) {
      const saved = safeGetItem(draftKey)
      contentRef.current = saved ?? ''
      setContent(saved ?? '')
    } else {
      contentRef.current = ''
      setContent('')
    }
    return () => {
      // Save on key change/unmount: the cleanup runs BEFORE the next key's
      // restore and always with the key it belongs to, so a quick channel
      // switch can never write the old channel's text over the new channel's
      // stored draft (#404). Only non-empty writes — the empty transition is
      // handled by the live-save effect below, and a no-op keeps StrictMode's
      // double-mount from wiping a draft before its restore re-reads it.
      if (draftKey && contentRef.current) safeSetItem(draftKey, contentRef.current)
    }
  }, [draftKey])

  // Live-save while composing. Keyed on content only: re-running on draftKey
  // would replay the pre-restore text into the new key — the race PBP-4
  // fixes. The key-change persist is the restore effect's cleanup above.
  useEffect(() => {
    if (draftKey) {
      if (content) safeSetItem(draftKey, content)
      else safeRemoveItem(draftKey)
    }
  }, [content])

  const [isNpc, setIsNpc] = useState(false)
  const [npcName, setNpcName] = useState('')
  const [npcAvatarUrl, setNpcAvatarUrl] = useState<string | null>(null)
  const [npcSuggestionsDismissed, setNpcSuggestionsDismissed] = useState(false)
  const [activeNpcIndex, setActiveNpcIndex] = useState(0)
  const [showIconPicker, setShowIconPicker] = useState(false)
  const [whisperTo, setWhisperTo] = useState<string>('')
  // A send belongs to the draft it started in. The composer survives a room
  // switch (#765), so each draft tracks its own pending send: a pending Main
  // send neither disables the new room's Send nor is cleared by another room's
  // completion. The token makes the release exact.
  const [pendingSends, setPendingSends] = useState<Record<string, string>>({})
  const currentDraftKey = draftKey ?? ''
  const isSubmitting = Boolean(pendingSends[currentDraftKey])
  // An unconfirmed send (no row id came back) keeps the draft; remembering its
  // request id per draft lets the resend replay instead of posting twice. The
  // fingerprint is the exact payload that was sent: changing the recipient (or
  // type, reply, NPC) while keeping the text is a different message.
  const unconfirmedSendsRef = useRef<Map<string, { fingerprint: string; clientRequestId: string }>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  // When the active room turns a feature off, drop any in-progress use of it so
  // a hidden control never leaves a stale scene/NPC/whisper queued (#621).
  useEffect(() => {
    if (!capabilities.allow_scenes) {
      setIsScene(false)
      setEmphasizeLast(true)
    }
    if (!capabilities.allow_npc) {
      setIsNpc(false)
      setNpcName('')
      setNpcAvatarUrl(null)
    }
    if (!capabilities.allow_whispers) setWhisperTo('')
  }, [capabilities.allow_scenes, capabilities.allow_npc, capabilities.allow_whispers])

  // Compose modes belong to one draft. The composer now survives a room switch
  // (#765), so clear them on a key change instead of relying on a remount: a
  // whisper target or scene mode picked in Main must never leak into a room.
  const compositionRef = useRef(0)
  useEffect(() => {
    // A new composition owns the composer: work started in the previous visit
    // must not land here, and a picker left open belongs to it too.
    compositionRef.current += 1
    setShowIconPicker(false)
    setIsScene(false)
    setEmphasizeLast(true)
    setIsNpc(false)
    setNpcName('')
    setNpcAvatarUrl(null)
    setNpcSuggestionsDismissed(false)
    setWhisperTo('')
    setMentionState(null)
    setError(null)
    setImageError(null)
  }, [draftKey])
  const dragDepth = useRef(0)
  const [isExpanded, setIsExpanded] = useState(false)
  const [mentionState, setMentionState] = useState<{ start: number; query: string } | null>(null)
  const [activeMentionIndex, setActiveMentionIndex] = useState(0)
  const listboxId = useId()
  const npcListId = useId()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // Dismiss the NPC roster dropdown on outside click (#633).
  const npcPickerRef = useClickOutside<HTMLDivElement>(() => setNpcSuggestionsDismissed(true), isNpc)
  const { uploadEnabled, settingsLoading, uploading, uploadImage } = useImageUpload(channelId)
  const { addToast } = useToast()

  const matchedNpc = npcName.trim()
    ? npcs.find(n => n.name.toLowerCase() === npcName.trim().toLowerCase())
    : undefined
  const npcNameMatches = npcName.trim()
    ? npcs.filter(n => n.name.toLowerCase().includes(npcName.trim().toLowerCase())).slice(0, 5)
    : []
  // Explicitly dismissable: an exact-name match still "includes" itself, so
  // the list can't be purely derived or a selection never closes it (#633).
  const npcSuggestionsOpen = npcNameMatches.length > 0 && !npcSuggestionsDismissed
  // Existing NPC wins; otherwise the explicitly-picked/shuffled avatar.
  const resolvedNpcAvatar = matchedNpc?.avatar_url || npcAvatarUrl

  const toggleNpc = (on: boolean) => {
    setIsNpc(on)
    setIsScene(false)
    setEmphasizeLast(true)
    if (on && !npcAvatarUrl) setNpcAvatarUrl(randomNpcIconUrl())
  }

  // Single NPC-selection path shared by mouse and keyboard (#633).
  const selectNpc = (npc: Npc) => {
    setNpcName(npc.name)
    setNpcAvatarUrl(npc.avatar_url)
    setNpcSuggestionsDismissed(true)
  }

  // Auto-resize textarea. The shell carries the border, so this borderless
  // textarea's offsetHeight/clientHeight differ by 0; the delta is kept because
  // a height of exactly scrollHeight leaves a bordered box short and every
  // browser draws a scrollbar (#722). Only allow scrolling once the cap binds.
  const resizeComposer = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const border = textarea.offsetHeight - textarea.clientHeight
    const grown = textarea.scrollHeight > MAX_COMPOSER_HEIGHT
    textarea.style.height = `${(grown ? MAX_COMPOSER_HEIGHT : textarea.scrollHeight) + border}px`
    textarea.style.overflowY = grown ? 'auto' : 'hidden'
  }, [])

  useEffect(() => {
    // Re-measure on content, and on a mode switch: Scene and NPC mode swap in
    // the serif face, which re-wraps the same draft onto different lines.
    resizeComposer()
  }, [content, isScene, isNpc, whisperTo, resizeComposer])

  // A narrower box wraps the same draft onto more lines without any content
  // change (window resize, device rotation), and a stale height would clip it
  // behind overflow-y: hidden. Watch the width only: our own height writes
  // change the box too, and reacting to those would loop.
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea || typeof ResizeObserver === 'undefined') return
    let lastWidth = textarea.clientWidth
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === lastWidth) return
      lastWidth = textarea.clientWidth
      resizeComposer()
    })
    observer.observe(textarea)
    return () => observer.disconnect()
  }, [resizeComposer])

  // Where the caret goes after a navigation, like a desktop chat app: opening a
  // channel or switching rooms leaves the box focused with the draft loaded.
  // Opening a channel is a fresh mount; a room switch re-runs this on the new
  // draft key, since the channel subtree survives the navigation (#765). Only a
  // non-touch pointer counts: a phone must keep its keyboard closed until the
  // player taps, and the room tablist's arrow keys must keep their focus.
  useEffect(() => {
    if (!lastInputWasMouse()) return
    const active = document.activeElement as HTMLElement | null
    const tag = active?.tagName
    // Never take focus away from a field the player is already in (room-create
    // name, search, …), nor from a modal that is still open.
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
    const frame = requestAnimationFrame(() => {
      const textarea = textareaRef.current
      if (!textarea) return
      textarea.focus({ preventScroll: true })
      // The restore commits after this effect, so the DOM value — not the
      // `content` state — is what the caret must land at the end of.
      textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    })
    return () => cancelAnimationFrame(frame)
  }, [draftKey])

  // Sorted A-Z case-insensitively (#521); @all stays first via showAllMention below.
  const matchedMembers = mentionState
    ? members
        .filter(m => m.character_name && m.character_name.toLowerCase().startsWith(mentionState.query.toLowerCase()))
        .sort((a, b) => a.character_name.localeCompare(b.character_name, undefined, { sensitivity: 'base' }))
    : []
  const showAllMention = isGM && mentionState && 'all'.startsWith(mentionState.query.toLowerCase())
  // Flattened option list: @all first (GM only), then matching members.
  const mentionOptions = [
    ...(showAllMention ? ['all' as string] : []),
    ...matchedMembers.map(m => m.character_name),
  ]
  const mentionOpen = mentionOptions.length > 0
  const memberStartIndex = showAllMention ? 1 : 0

  // Keep the highlight on a valid option when the list shrinks.
  useEffect(() => {
    setActiveMentionIndex(i => (mentionOpen ? Math.min(i, mentionOptions.length - 1) : 0))
  }, [mentionOptions.length, mentionOpen])

  // Keep the NPC highlight on a valid option when the list shrinks (#633).
  useEffect(() => {
    setActiveNpcIndex(i => (npcSuggestionsOpen ? Math.min(i, npcNameMatches.length - 1) : 0))
  }, [npcNameMatches.length, npcSuggestionsOpen])

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value
    const cursor = e.target.selectionStart ?? value.length
    setContent(value)
    // Detect an in-progress @mention: '@' preceded by start/whitespace, no spaces after.
    const uptoCursor = value.slice(0, cursor)
    const match = uptoCursor.match(/(^|\s)@([^\s]*)$/)
    if (match) {
      const atIndex = cursor - match[2].length - 1
      setMentionState({ start: atIndex, query: match[2] })
    } else {
      setMentionState(null)
    }
  }

  const selectMention = (name: string) => {
    if (!mentionState || !textareaRef.current) return
    const value = content
    const cursor = textareaRef.current.selectionStart ?? value.length
    const start = mentionState.start
    const next = value.slice(0, start) + '@' + name + ' ' + value.slice(cursor)
    setContent(next)
    setMentionState(null)
    requestAnimationFrame(() => {
      const ta = textareaRef.current
      if (!ta) return
      ta.focus()
      const pos = start + name.length + 2
      ta.setSelectionRange(pos, pos)
    })
  }

  // Single insertion path shared by the Upload button, drag-and-drop and the
  // Channel Media panel (#465): insert at the cursor, keep focus and move the
  // caret past the inserted markdown. Reads/writes contentRef so an async
  // caller (an in-flight upload) never writes a stale snapshot, and refuses
  // an insertion that would push the draft past MAX_MESSAGE_LENGTH (the
  // textarea maxLength only guards typed input).
  const insertAtCursor = useCallback((insertion: string) => {
    if (!insertion) return
    const ta = textareaRef.current
    const cursor = ta?.selectionStart ?? contentRef.current.length
    const current = contentRef.current
    const next = current.slice(0, cursor) + insertion + current.slice(cursor)
    if (next.length > MAX_MESSAGE_LENGTH) {
      setError(`Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`)
      return
    }
    setError(null)
    contentRef.current = next
    setContent(next)
    setMentionState(null)
    requestAnimationFrame(() => {
      const nextTa = textareaRef.current
      if (!nextTa) return
      nextTa.focus()
      nextTa.setSelectionRange(cursor + insertion.length, cursor + insertion.length)
    })
  }, [])

  const insertImagePaths = useCallback((paths: string[]) => {
    insertAtCursor(paths.map(p => `![](${p})\n`).join(''))
  }, [insertAtCursor])

  const applyFormat = useCallback((format: MarkdownFormat) => {
    const ta = textareaRef.current
    const start = ta?.selectionStart ?? contentRef.current.length
    const end = ta?.selectionEnd ?? start
    const result = applyMarkdownFormat(contentRef.current, start, end, format, MAX_MESSAGE_LENGTH)
    if (!result) {
      setError(`Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`)
      return
    }
    setError(null)
    contentRef.current = result.value
    setContent(result.value)
    setMentionState(null)
    // Focus inside the tap, not in the frame below: iOS only opens the soft
    // keyboard for focus it sees as part of the gesture. The caret has to wait
    // for React to commit the new value.
    textareaRef.current?.focus()
    requestAnimationFrame(() => {
      const nextTa = textareaRef.current
      if (!nextTa) return
      nextTa.setSelectionRange(result.selectionStart, result.selectionEnd)
    })
  }, [])

  // Sidebar whisper shortcut (#632). A no-op when the room turns whispers off:
  // the capability effect above would clear it anyway, and silently queuing a
  // hidden mode would be worse.
  const startWhisper = useCallback((userId: string) => {
    if (!capabilities.allow_whispers) return
    setIsScene(false)
    setEmphasizeLast(true)
    setWhisperTo(userId)
    textareaRef.current?.focus()
  }, [capabilities.allow_whispers])

  useImperativeHandle(ref, () => ({ insertImages: insertImagePaths, startWhisper }), [insertImagePaths, startWhisper])

  // True while the composition that started this async work is still the one
  // on screen. A→B→A matches the draft key again, so the composition (visit)
  // token is what distinguishes the two.
  const compositionCurrent = (origin: string | null, composition: number) =>
    draftKeyRef.current === origin && compositionRef.current === composition

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const origin = draftKeyRef.current
    const composition = compositionRef.current
    setImageError(null)
    try {
      // ~1200px keeps maps/handouts legible; storage cost stays tiny after the
      // JPEG re-encode.
      const publicUrl = await uploadImage(file, 'message', 1200)
      // The player can switch rooms mid-upload: the image belongs to the draft
      // it was picked in, never to the one now on screen (#765).
      if (!publicUrl || !compositionCurrent(origin, composition)) return
      insertImagePaths([publicUrl])
      addToast('Image uploaded', 'success')
    } catch (err) {
      if (!compositionCurrent(origin, composition)) return
      setImageError(err instanceof Error ? err.message : 'Failed to upload image.')
    }
  }

  // Drag-and-drop is a desktop-only entry point for the same upload flow,
  // available only when a GM may actually upload. Non-GM/no-op leaves the
  // browser's default drop behavior untouched (acceptance #4).
  const canDropImages = isGM && !subChannelId && uploadEnabled && !settingsLoading

  const handleDragEnter = (e: React.DragEvent) => {
    if (!canDropImages) return
    e.preventDefault()
    dragDepth.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    if (!canDropImages) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = () => {
    if (!canDropImages) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const handleDrop = async (e: React.DragEvent) => {
    if (!canDropImages) return
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (!files.length) return
    const origin = draftKeyRef.current
    const composition = compositionRef.current
    setImageError(null)
    const images = files.filter(f => f.type.startsWith('image/'))
    const rejected = files.length - images.length
    const paths: string[] = []
    let failed = 0
    for (const file of images) {
      try {
        const path = await uploadImage(file, 'message', 1200)
        if (path) paths.push(path)
      } catch {
        failed += 1
      }
    }
    // A room switch mid-upload drops the batch: it belongs to the draft it was
    // dropped on, not to the one now on screen (#765).
    if (!compositionCurrent(origin, composition)) return
    // Successful files still insert; failures/rejections report inline. Both
    // can happen in one batch, so report them together.
    if (paths.length) insertImagePaths(paths)
    const problems: string[] = []
    if (failed > 0) problems.push(failed === 1 ? 'Failed to upload image.' : `Failed to upload ${failed} images.`)
    if (rejected > 0) problems.push('Please choose an image file.')
    if (problems.length) setImageError(problems.join(' '))
  }

  const handleNpcImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const origin = draftKeyRef.current
    const composition = compositionRef.current
    setImageError(null)
    try {
      const publicUrl = await uploadImage(file, 'npc')
      // Same room-switch rule as the message upload: a portrait picked for one
      // draft must never land on the room now on screen (#765).
      if (!publicUrl || !compositionCurrent(origin, composition)) return
      setNpcAvatarUrl(publicUrl)
    } catch (err) {
      if (!compositionCurrent(origin, composition)) return
      setImageError(err instanceof Error ? err.message : 'Failed to upload image.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!content.trim()) return
    if (isNpc && !npcName.trim()) {
      setError('Enter an NPC name to speak as.')
      return
    }

    // The draft this send belongs to: a slow send can resolve after the player
    // switched rooms, and its cleanup must never blank the new room's draft
    // (#765). The sent text is the revision that may be cleared — coming back
    // to this room and typing something new must survive it.
    const origin = draftKeyRef.current
    const draftSlot = origin ?? ''
    // One send per draft at a time; other drafts keep their own pending send.
    if (pendingSends[draftSlot]) return
    const token = crypto.randomUUID()
    setPendingSends(prev => ({ ...prev, [draftSlot]: token }))
    const sentContent = content
    setError(null)
    try {
      const { content: mentionContent } = linkifyMentions(content, members, { allMentionEnabled: isGM })

      const payload: MessageSendPayload = {
        content: mentionContent,
        type: isNpc ? 'npc' : isScene ? 'scene' : 'regular',
        whisper_to: whisperTo || undefined,
      }
      if (isNpc) {
        payload.npc_name = npcName.trim()
        payload.npc_avatar_url = resolvedNpcAvatar ?? undefined
      }
      if (isScene) payload.emphasize_last_paragraph = emphasizeLast
      if (replyTo) payload.reply_to = replyTo.id

      // A resend after an unconfirmed send replays the same request id, so a
      // write that landed without returning a row cannot post twice. The whole
      // outgoing payload has to match: a different recipient with the same text
      // is a different message.
      const fingerprint = JSON.stringify([
        payload.content,
        payload.type,
        payload.whisper_to ?? null,
        payload.reply_to ?? null,
        payload.npc_name ?? null,
        payload.npc_avatar_url ?? null,
        payload.emphasize_last_paragraph ?? null,
      ])
      const remembered = unconfirmedSendsRef.current.get(draftSlot)
      const replayId = remembered?.fingerprint === fingerprint ? remembered.clientRequestId : undefined
      const result = replayId
        ? await onSendMessage(payload, { clientRequestId: replayId })
        : await onSendMessage(payload)
      if (result?.status === 'unconfirmed') {
        // Nothing on screen can offer Retry (the row may belong to a room the
        // player left), so keep the draft and say so instead of clearing it.
        unconfirmedSendsRef.current.set(draftSlot, { fingerprint, clientRequestId: result.clientRequestId })
        if (draftKeyRef.current === origin && contentRef.current === sentContent) {
          setError('Message was not confirmed. Check the room before resending.')
        }
        return
      }
      // Only this draft's replay id is settled by this send.
      unconfirmedSendsRef.current.delete(draftSlot)
      // Remove the stored draft only while it still holds the text that was
      // sent. The player can return to this room and edit before a slow send
      // resolves; that newer draft must survive (#765 review).
      if (origin && safeGetItem(origin) === sentContent) safeRemoveItem(origin)
      if (draftKeyRef.current !== origin || contentRef.current !== sentContent) return
      setContent('')
      setIsScene(false)
      setEmphasizeLast(true)
      setIsNpc(false)
      setNpcName('')
      setNpcAvatarUrl(null)
      setWhisperTo('')
      setMentionState(null)
      onCancelReply?.()
    } catch (err) {
      console.error('Failed to send message:', err)
      if (draftKeyRef.current === origin) setError('Failed to send message. Please try again.')
    } finally {
      // Only release the token this send owns; a newer send in another draft
      // (or a resend that raced it) keeps its own.
      setPendingSends(prev => {
        if (prev[draftSlot] !== token) return prev
        const next = { ...prev }
        delete next[draftSlot]
        return next
      })
    }
  }

  // A handled keydown should never be handled twice if a browser still emits
  // beforeinput for the same character (some Android IMEs do).
  const handledByKeydownRef = useRef<string | null>(null)

  // Single markdown auto-pair action shared by hardware keyboards (keydown) and
  // soft keyboards (beforeinput). Returns whether it handled the character.
  const applyAutoPair = useCallback((char: string): boolean => {
    const textarea = textareaRef.current
    if (!textarea) return false
    const caret = textarea.selectionStart ?? 0
    if (caret !== textarea.selectionEnd) return false
    const outcome = markdownAutoPair(textarea.value, caret, char)
    if (!outcome) return false
    if (outcome.kind === 'skip') {
      textarea.setSelectionRange(caret + 1, caret + 1)
    } else {
      contentRef.current = outcome.value
      setContent(outcome.value)
      setMentionState(null)
      requestAnimationFrame(() => {
        textareaRef.current?.setSelectionRange(outcome.caret, outcome.caret)
      })
    }
    return true
  }, [])

  // Soft keyboards (iOS, several Android IMEs) type through a composition, so
  // keydown never carries a usable key there; beforeinput is what they emit.
  // preventDefault leaves the DOM untouched, keeping state and DOM in lockstep.
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const handleBeforeInput = (event: InputEvent) => {
      if (event.inputType !== 'insertText' || event.isComposing) return
      const data = event.data
      // Single characters only: paste, drop and autocorrect replacements keep
      // the browser's own behavior.
      if (!data || data.length !== 1) return
      const handledByKeydown = handledByKeydownRef.current === data
      handledByKeydownRef.current = null
      if (handledByKeydown) return
      if (applyAutoPair(data)) event.preventDefault()
    }
    textarea.addEventListener('beforeinput', handleBeforeInput)
    return () => textarea.removeEventListener('beforeinput', handleBeforeInput)
  }, [applyAutoPair])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Markdown auto-pair: close a delimiter as it is typed and step over a
    // closer that is already there. Handled before the mention/send branches,
    // and before the character reaches the textarea, so component state and
    // the DOM value can never drift apart.
    // AltGr arrives as ctrl+alt on Windows and is how a French layout types
    // `~` and `` ` ``, so only a plain ctrl is a real modifier.
    const modifierOnly = e.metaKey || (e.ctrlKey && !e.altKey)
    if (e.key.length === 1 && !modifierOnly && !e.nativeEvent.isComposing && applyAutoPair(e.key)) {
      handledByKeydownRef.current = e.key
      e.preventDefault()
      return
    }

    // Send on Cmd/Ctrl + Enter
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSubmit(e as unknown as React.FormEvent)
      return
    }
    // Enter/Tab while a mention is open picks the highlighted option instead of submitting
    if (mentionOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveMentionIndex(i => (i + 1) % mentionOptions.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveMentionIndex(i => (i - 1 + mentionOptions.length) % mentionOptions.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        selectMention(mentionOptions[activeMentionIndex])
        return
      }
      // Escape cancels the mention list without inserting anything;
      // stopPropagation keeps the same keypress from also closing a modal
      // below via the useEscapeToClose stack.
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setMentionState(null)
      }
    }
  }

  // ponytail: touch users lose the shortcut tip; title on send button covers pointer users
  const isMac = typeof window !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0
  const isMobile = useMediaQuery('(max-width: 640px)')

  // Human-readable list of the features this room turns off (#621 Phase 2),
  // shown in the options panel so a hidden control is explained, not just gone.
  const offCapabilities: string[] = []
  if (!capabilities.allow_dice) offCapabilities.push('Dice')
  if (!capabilities.allow_scenes) offCapabilities.push('Scenes')
  if (!capabilities.allow_npc) offCapabilities.push('NPCs')
  if (!capabilities.allow_whispers) offCapabilities.push('Whispers')

  const optionsContent = (
    <div className="flex flex-col gap-2 w-full">
      <div data-testid="composer-options-row" className="flex flex-wrap items-center gap-1.5">
        {onXCard && (
          <button
            type="button"
            onClick={onXCard}
            aria-label="X-Card"
            className={`${chipBase} ${chipIdle} text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 border-red-200 dark:border-red-800`}
            title="X-Card: privately flag the current scene to the GM"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <rect x="4" y="4" width="16" height="16" rx="2" strokeWidth="2" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 8l8 8M16 8l-8 8" />
            </svg>
            X Card
          </button>
        )}

        {isGM && !subChannelId && (
          <label
            className={`${chipBase} ${chipIdle} cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed`}
            title="Upload an image"
          >
            <input
              type="file"
              accept="image/*"
              aria-label="Upload Image"
              disabled={uploading || !uploadEnabled || settingsLoading}
              onChange={handleImageUpload}
              className="sr-only"
            />
            {uploading ? (
              <span
                className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent"
                aria-hidden="true"
              />
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            )}
            <span role="status">{uploading ? 'Uploading...' : 'Upload'}</span>
          </label>
        )}

        {isGM && capabilities.allow_scenes && (
          <button
            type="button"
            aria-pressed={isScene}
            aria-label="Scene Description"
            onClick={() => {
              const next = !isScene
              setIsScene(next)
              if (next) setIsNpc(false)
              else setEmphasizeLast(true)
            }}
            className={`${chipBase} ${isScene ? chipActive : chipIdle}`}
            title="Scene Description"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
            </svg>
            Scene
          </button>
        )}

        {/* Scene-only (#806): turns the closing-paragraph emphasis off for the
            next scene. On by default, so writing a scene is unchanged. */}
        {isGM && isScene && (
          <button
            type="button"
            aria-pressed={emphasizeLast}
            aria-label="Emphasize ending"
            onClick={() => setEmphasizeLast(prev => !prev)}
            className={`${chipBase} ${emphasizeLast ? chipActive : chipIdle}`}
            title="Highlight the scene's last paragraph"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5h16M4 11h16M4 17h9" />
              <rect x="3" y="15" width="12" height="4" rx="1.5" fill="currentColor" stroke="none" opacity={0.28} />
            </svg>
            Emphasize ending
          </button>
        )}

        {isGM && capabilities.allow_npc && (
          <button
            type="button"
            aria-pressed={isNpc}
            aria-label="NPC Mode"
            onClick={() => toggleNpc(!isNpc)}
            className={`${chipBase} ${isNpc ? chipActive : chipIdle}`}
            title="Speak as an NPC"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            NPC
          </button>
        )}

        {!isScene && capabilities.allow_whispers && (
          <Menu
            icon={
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            }
            label="Whisper"
            value={whisperTo}
            onSelect={setWhisperTo}
            popup={isMobile}
            active={whisperTo !== ''}
            options={[
              { value: '', label: 'Everyone (Public)' },
              ...members.map(m => ({ value: m.user_id, label: m.character_name, hint: m.profile?.display_name || undefined })),
            ]}
          />
        )}
      </div>

      {offCapabilities.length > 0 && (
        <p className="text-xs text-surface-400 dark:text-surface-500">
          Turned off in this room: {offCapabilities.join(', ')}.
        </p>
      )}
    </div>
  )

  // Collapsed-state indicator bar: a small chip per active option so the GM
  // sees what's queued (scene/NPC/whisper) without opening the options
  // panel. Clicking a chip reopens the panel.
  const whisperMember = whisperTo ? members.find(m => m.user_id === whisperTo) : undefined
  const indicatorChips: { key: string; label: string; icon: React.ReactNode }[] = []
  if (isScene) {
    indicatorChips.push({
      // #806: the qualifier rides on the Scene chip so the bar keeps one chip
      // per queued mode.
      key: 'scene',
      label: emphasizeLast ? 'Scene' : 'Scene · no ending emphasis',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
        </svg>
      ),
    })
  }
  if (isNpc) {
    indicatorChips.push({
      key: 'npc',
      label: 'NPC',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
    })
  }
  if (whisperMember) {
    indicatorChips.push({
      key: 'whisper',
      label: `Whisper: ${whisperMember.character_name}`,
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      ),
    })
  }

  return (
    <div className="bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 p-2 sm:p-4 short:p-1">
      <form
        onSubmit={handleSubmit}
        data-testid="composer-dropzone"
        data-dragging={isDragging}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={isDragging ? 'rounded-lg ring-2 ring-inset ring-indigo-400' : undefined}
      >
        <div className="flex flex-col space-y-2">
          {/* Reply target bar */}
          {replyTo && (
            <div className="flex items-center space-x-2 px-2 text-sm bg-indigo-50 dark:bg-indigo-950 border border-indigo-100 dark:border-indigo-900 rounded-md py-1.5">
              <svg className="w-4 h-4 flex-shrink-0 text-indigo-500 dark:text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
              </svg>
              <span className="text-xs text-gray-700 dark:text-gray-300 truncate">
                <span className="font-medium text-indigo-700 dark:text-indigo-300">Replying to {replyTo.senderName || 'someone'}:</span>{' '}
                {replyTo.content.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')}
              </span>
              <button
                type="button"
                onClick={onCancelReply}
                className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center text-gray-400 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-400"
                aria-label="Cancel reply"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
          )}

          {/* Controls row */}
          {isExpanded && !isMobile && (
            <div className="px-2 sm:px-0 mb-2">{optionsContent}</div>
          )}
          {isExpanded && isMobile && (
            <BottomSheet title="Options" onClose={() => setIsExpanded(false)}>{optionsContent}</BottomSheet>
          )}

          {/* NPC config row */}
          {isNpc && (
            <div className="flex flex-wrap items-center gap-2 px-2 sm:px-0">
              <div className="relative flex-1 min-w-[160px]" ref={npcPickerRef}>
                <input
                  value={npcName}
                  onChange={(e) => { setNpcName(e.target.value); setNpcSuggestionsDismissed(false) }}
                  onFocus={() => setNpcSuggestionsDismissed(false)}
                  onKeyDown={(e) => {
                    if (!npcSuggestionsOpen) return
                    if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      setActiveNpcIndex(i => (i + 1) % npcNameMatches.length)
                      return
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      setActiveNpcIndex(i => (i - 1 + npcNameMatches.length) % npcNameMatches.length)
                      return
                    }
                    // Plain Tab picks the highlighted option; Shift+Tab must keep
                    // its native reverse-focus behavior, never select (#636).
                    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                      e.preventDefault()
                      selectNpc(npcNameMatches[activeNpcIndex])
                      return
                    }
                    // Escape cancels the NPC list without inserting anything;
                    // stopPropagation keeps the same keypress from also closing a modal
                    // below via the useEscapeToClose stack.
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      setNpcSuggestionsDismissed(true)
                    }
                  }}
                  maxLength={MAX_NPC_NAME_LENGTH}
                  placeholder="NPC name (reuse existing or create new)"
                  aria-label="NPC Name"
                  role="combobox"
                  aria-autocomplete={npcSuggestionsOpen ? 'list' : undefined}
                  aria-expanded={npcSuggestionsOpen}
                  aria-controls={npcSuggestionsOpen ? npcListId : undefined}
                  aria-activedescendant={npcSuggestionsOpen ? `${npcListId}-option-${Math.min(activeNpcIndex, npcNameMatches.length - 1)}` : undefined}
                  className="block w-full bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-600 rounded-md text-sm py-1.5 px-3 focus:ring-indigo-500 focus:border-indigo-500"
                />
                {npcSuggestionsOpen && (
                  <div id={npcListId} role="listbox" aria-label="NPC suggestions" className="absolute top-full mt-1 left-0 right-0 z-20 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                    {npcNameMatches.map((n, i) => (
                      <button
                        key={n.id}
                        type="button"
                        role="option"
                        id={`${npcListId}-option-${i}`}
                        aria-selected={activeNpcIndex === i}
                        onMouseDown={(e) => { e.preventDefault(); selectNpc(n) }}
                        // Click-only activation (keyboard Enter/Space on the
                        // focused option, screen-reader click) sends no
                        // mousedown; the mouse path already unmounted the row
                        // by click time, so this can't double-select (#636).
                        onClick={() => selectNpc(n)}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center space-x-2 ${activeNpcIndex === i ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-indigo-50 dark:hover:bg-indigo-950'}`}
                      >
                        <Avatar className={`h-5 w-5 rounded-full flex-shrink-0 ${isNpcIconUrl(n.avatar_url) ? 'dark:invert' : ''}`} src={n.avatar_url} alt="" referrerPolicy="no-referrer" />
                        <span className="font-medium text-gray-900 dark:text-gray-100">{n.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {resolvedNpcAvatar && (
                <SignedImg
                  className={`h-8 w-8 rounded-full ${isNpcIconUrl(resolvedNpcAvatar) ? 'dark:invert' : ''}`}
                  src={resolvedNpcAvatar}
                  alt={matchedNpc ? `${matchedNpc.name} portrait` : 'NPC portrait preview'}
                  referrerPolicy="no-referrer"
                />
              )}
              <button
                type="button"
                onClick={() => setNpcAvatarUrl(randomNpcIconUrl())}
                className="h-11 w-11 shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-full transition-colors"
                aria-label="Randomize NPC portrait"
                title="Random portrait"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setShowIconPicker(true)}
                className="h-11 w-11 shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-full transition-colors"
                aria-label="Choose NPC portrait"
                title="Choose portrait"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <label
                className="h-11 w-11 shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-within:ring-2 focus-within:ring-primary-500"
                title="Upload portrait"
              >
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Upload NPC portrait"
                  disabled={uploading || !uploadEnabled || settingsLoading}
                  onChange={handleNpcImageUpload}
                  // Visually hidden but keyboard-focusable: a `hidden` input
                  // inside a label can never receive focus, locking keyboard
                  // users out of the file picker (issue #561 review). The
                  // label's focus-within ring shows where focus is.
                  className="sr-only"
                />
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </label>
            </div>
          )}

          {showIconPicker && (
            <IconPicker
              onPick={(url) => { setNpcAvatarUrl(url); setShowIconPicker(false) }}
              onClose={() => setShowIconPicker(false)}
            />
          )}

          {error && (
            <div className="mb-2 p-2 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-400 text-sm rounded-md border border-red-200 dark:border-red-800">
              {error}
            </div>
          )}

          {imageError && (
            <div className="mb-2 p-2 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-400 text-sm rounded-md border border-red-200 dark:border-red-800 flex items-center justify-between gap-2" role="alert">
              <span>{imageError}</span>
              <button
                type="button"
                onClick={() => setImageError(null)}
                aria-label="Dismiss upload error"
                className="shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-md text-red-700 dark:text-red-400 hover:text-red-900 dark:hover:text-red-200"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {!isExpanded && indicatorChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-2 sm:px-0">
              {indicatorChips.map(chip => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setIsExpanded(true)}
                  aria-label={`Edit ${chip.label}`}
                  className={`${chipBase} ${chipActive}`}
                >
                  {chip.icon}
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <div
              data-testid="composer-shell"
              className={`flex flex-col rounded-2xl border border-gray-300 dark:border-gray-600 shadow-sm transition-colors focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 ${isScene || isNpc ? 'bg-parchment dark:bg-parchment-dark' : whisperTo ? 'bg-purple-50 dark:bg-purple-950' : 'bg-white dark:bg-gray-800'}`}
            >
              {/* #885: on a short viewport the toolbar yields its height to the
                  message list; Markdown syntax still works when typed. */}
              <div className="short:hidden">
                <MarkdownToolbar onApply={applyFormat} />
              </div>
              <textarea
                ref={textareaRef}
                value={content}
                onChange={handleChange}
                maxLength={MAX_MESSAGE_LENGTH}
                onKeyDown={handleKeyDown}
                role="combobox"
                aria-autocomplete={mentionOpen ? 'list' : undefined}
                aria-expanded={mentionOpen}
                aria-controls={mentionOpen ? listboxId : undefined}
                aria-activedescendant={mentionOpen ? `${listboxId}-option-${Math.min(activeMentionIndex, mentionOptions.length - 1)}` : undefined}
                aria-label="Message"
                placeholder={`Message #${roomName ?? 'room'}`}
                className={`block w-full border-0 bg-transparent text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-0 sm:text-sm resize-none py-2 px-4 ${isScene || isNpc ? 'font-serif' : ''}`}
                rows={1}
              />
              <div className="flex items-center gap-1 px-1.5 pb-1.5">
                <button
                  type="button"
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="p-3 text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 flex-shrink-0"
                  aria-label="Toggle options"
                >
                  <svg className={`w-5 h-5 transform transition-transform ${isExpanded ? 'rotate-45 text-indigo-600' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                </button>
                <div className="flex-1" />
                <button
                  type="submit"
                  disabled={isSubmitting || !content.trim()}
                  className="p-3 flex-shrink-0 inline-flex items-center justify-center border border-transparent text-sm font-medium rounded-full shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
                  aria-label="Send"
                  title={`Send (${isMac ? '⌘' : 'Ctrl'} + Enter)`}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              </div>
            </div>
            {(showAllMention || matchedMembers.length > 0) && (
              <div id={listboxId} role="listbox" aria-label="Mention options" className="absolute bottom-full mb-1 left-0 right-0 z-20 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                {showAllMention && (
                  <button
                    type="button"
                    role="option"
                    id={`${listboxId}-option-0`}
                    aria-selected={activeMentionIndex === 0}
                    onMouseDown={(e) => { e.preventDefault(); selectMention('all') }}
                    className={`w-full text-left px-3 py-2 text-sm flex items-center space-x-2 ${activeMentionIndex === 0 ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-indigo-50 dark:hover:bg-indigo-950'}`}
                  >
                    <span className="font-medium text-gray-900 dark:text-gray-100">@all</span>
                    <span className="text-xs text-gray-400 dark:text-gray-400">All players</span>
                  </button>
                )}
                {matchedMembers.map((m, i) => {
                  const active = activeMentionIndex === memberStartIndex + i
                  // Channel portrait → account picture → initial (#743).
                  const avatarSrc = m.character_avatar_url || m.profile?.avatar_url || ''
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      id={`${listboxId}-option-${memberStartIndex + i}`}
                      aria-selected={active}
                      onMouseDown={(e) => { e.preventDefault(); selectMention(m.character_name) }}
                      className={`w-full text-left px-3 py-2 text-sm flex items-center space-x-2 ${active ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-indigo-50 dark:hover:bg-indigo-950'}`}
                    >
                      {avatarSrc ? (
                        <Avatar className="h-5 w-5 rounded-full flex-shrink-0" src={avatarSrc} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center text-[0.6rem] font-medium text-indigo-500 dark:text-indigo-400 flex-shrink-0">
                          {(m.character_name[0] || '?').toUpperCase()}
                        </span>
                      )}
                      <span className="font-medium text-gray-900 dark:text-gray-100">{m.character_name}</span>
                      {m.profile?.display_name && <span className="text-xs text-gray-400 dark:text-gray-400">({m.profile.display_name})</span>}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  )
})
