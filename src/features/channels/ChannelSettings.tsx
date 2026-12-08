import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Database } from '../../types/database'
import { hashPassword } from '../../lib/crypto'
import { copyToClipboard } from '../../lib/clipboard'
import { GAME_SYSTEM_OPTIONS } from '../../game-systems'
import { useToast } from '../../contexts/ToastContext'
import { useSafetyTools } from './useSafetyTools'
import { useUpdateChannelSettings } from './useUpdateChannelSettings'
import { usePendingJoinRequests } from './usePendingJoinRequests'
import { channelTimestamp } from './lobbyFormat'
import { useChannelMaintenance } from './useChannelMaintenance'
import { useChannelAvatar } from './useChannelAvatar'
import { useImageUpload } from '../../hooks/useImageUpload'
import { SignedImg } from '../../components/SignedImg'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { toError } from '../../lib/errors'
import { trackEvent } from '../../lib/analytics'
import {
  TAB_FIELDS,
  TAB_IDS,
  TAB_LABELS,
  dirtyKeys,
  initialForm,
  tabForField,
  type ChannelSettingsForm,
  type ChannelSettingsTab,
} from './channelSettingsForm'
import {
  MAX_CHANNEL_NAME_LENGTH,
  MAX_SAFETY_TEXT_LENGTH,
  MAX_URL_LENGTH,
  MAX_LISTING_TEXT_LENGTH,
  MAX_APPLICATION_PROMPT_LENGTH,
} from '../../constants'

type Channel = Database['public']['Tables']['channels']['Row']

// The server only checks the scheme, so `https://` (no host) would save and
// render as a link with nowhere to go. Parse it here: a real host is required.
function isWebLink(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    return new URL(value).hostname !== ''
  } catch {
    return false
  }
}

interface ChannelSettingsProps {
  channel: Channel
  gmOnlyResourcesUrl?: string | null
  hasPassword?: boolean
  onClose: () => void
  onUpdate: () => void
}

const TAB_CLASS =
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-t-md px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500'
const TAB_ACTIVE = 'bg-white text-primary-700 dark:bg-surface-800 dark:text-primary-300'
const TAB_IDLE =
  'text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200'

export function ChannelSettings({ channel, gmOnlyResourcesUrl: gmOnlyResourcesUrlProp = null, hasPassword = false, onClose, onUpdate }: ChannelSettingsProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef)
  const navigate = useNavigate()
  const { addToast } = useToast()
  const { updateChannelSettings } = useUpdateChannelSettings()
  const { fetchChannelMessages, archiveChannel } = useChannelMaintenance()

  // One form object: the tabs share it, and dirty state is derived from it.
  const [initial] = useState<ChannelSettingsForm>(() => initialForm(channel, gmOnlyResourcesUrlProp))
  const [form, setForm] = useState<ChannelSettingsForm>(initial)
  // What the server last accepted. Only a successful save moves it.
  const [baseline, setBaseline] = useState<ChannelSettingsForm>(initial)
  const patch = (changes: Partial<ChannelSettingsForm>) => setForm(prev => ({ ...prev, ...changes }))

  const dirty = dirtyKeys(form, baseline)
  const isDirty = dirty.size > 0
  const tabDirty = (id: ChannelSettingsTab) => TAB_FIELDS[id].some(key => dirty.has(key))

  // One switch, one source of truth: the form's join mode decides the listing
  // fields, the public link area and whether the Applications tab exists.
  const listed = form.joinMode === 'approval'
  // A listing a server admin removed cannot be re-listed — the server raises on
  // it — so the switch is locked off with the reason instead of failing at save.
  const listingLocked = Boolean(channel.listing_takedown_at)
  const visibleTabs = listed ? TAB_IDS : TAB_IDS.filter(id => id !== 'applications')
  // Mirrors the server's "approval needs a description and constraints" rule.
  // Derived, never stored: filling a field clears the message without a save.
  const missingListingCopy = listed
    && (form.description.trim() === '' || form.constraints.trim() === '')

  const [activeTab, setActiveTab] = useState<ChannelSettingsTab>('general')
  const [safetyVisited, setSafetyVisited] = useState(false)
  const tabListRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLFieldSetElement>(null)

  // Automatic activation, matching CampaignNotesModal — arrows move focus and
  // selection together, so there is no second "focused tab" state to keep in sync.
  const selectTab = (id: ChannelSettingsTab) => {
    setActiveTab(id)
    // Opening Safety starts its read; the fields are only written back once
    // that read has settled (see the save payload).
    if (id === 'safety') setSafetyVisited(true)
    tabListRef.current?.querySelector<HTMLElement>(`[data-settings-tab="${id}"]`)?.focus()
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    // The strip may be shorter than TAB_IDS (Applications hides while private).
    const i = visibleTabs.indexOf(activeTab)
    const next = e.key === 'ArrowRight' ? (i + 1) % visibleTabs.length
      : e.key === 'ArrowLeft' ? (i - 1 + visibleTabs.length) % visibleTabs.length
      : e.key === 'Home' ? 0 : visibleTabs.length - 1
    selectTab(visibleTabs[next])
  }

  const [confirmArchive, setConfirmArchive] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const { safetyTools, loading: safetyLoading, loaded: safetyLoaded } = useSafetyTools(channel.id, safetyVisited)

  // Discovery / listing state (#674). The GM publishes the channel with the
  // single "List this game publicly" switch: that is what makes it apply-only,
  // discoverable in the Lobby and listed on the public /directory.
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmDelist, setConfirmDelist] = useState(false)
  const [decidingId, setDecidingId] = useState<string | null>(null)
  const { requests, loading: requestsLoading, error: requestsError, refetch: refetchRequests, decide } =
    usePendingJoinRequests(channel.id)

  const [isSubmitting, setIsSubmitting] = useState(false)

  // A save (or a join-request decision) marks the parent as stale, but the
  // refresh is deferred to close: onUpdate() sets the channel page back to its
  // loading skeleton, which would unmount this dialog and its tab.
  const refreshOnCloseRef = useRef(false)
  const closeDialog = () => {
    if (refreshOnCloseRef.current) onUpdate()
    onClose()
  }

  // Every close path (Escape, backdrop, Cancel) goes through the guard, so an
  // accidental dismissal cannot lose an edit.
  const requestClose = () => {
    if (isSubmitting) return
    if (!isDirty) {
      closeDialog()
      return
    }
    setConfirmDiscard(true)
  }
  useEscapeToClose(requestClose)

  useEffect(() => {
    if (!safetyTools) return
    // The fetch fills in values the form was initialized without. Each field
    // takes its saved value only if the GM has not edited it, and the baseline
    // adopts both, or merely opening Safety would look like an edit.
    const values = {
      safetyLines: form.safetyLines === baseline.safetyLines ? safetyTools.lines : form.safetyLines,
      safetyVeils: form.safetyVeils === baseline.safetyVeils ? safetyTools.veils : form.safetyVeils,
    }
    setForm(prev => ({ ...prev, ...values }))
    setBaseline(prev => ({ ...prev, safetyLines: safetyTools.lines, safetyVeils: safetyTools.veils }))
  }, [safetyTools])

  // Keep the active tab in view when the strip overflows, and start the new
  // panel at the top: switching tabs is a real content change.
  useEffect(() => {
    tabListRef.current?.querySelector<HTMLElement>(`[data-settings-tab="${activeTab}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [activeTab])

  // Turning the listing off hides Applications. A selected tab that no longer
  // exists would leave the panel labelled by a missing tab, so fall back to the
  // tab that owns the switch the GM just touched.
  useEffect(() => {
    if (!listed && activeTab === 'applications') setActiveTab('listing')
  }, [listed, activeTab])

  // Changing password logic. The saved flag is local: the parent refresh that
  // refreshes `hasPassword` waits until the dialog closes, so the copy would
  // otherwise describe the password from before this save.
  const [showPassword, setShowPassword] = useState(false)
  const [passwordSaved, setPasswordSaved] = useState(hasPassword)
  useEffect(() => { setPasswordSaved(hasPassword) }, [hasPassword])

  const { uploadEnabled, settingsLoading, uploading, uploadAvatar } = useChannelAvatar(channel.id, () => {
    addToast('Channel avatar updated', 'success')
  })
  const [avatarUrl, setAvatarUrl] = useState(channel.avatar_url || '')
  const [avatarError, setAvatarError] = useState<string | null>(null)

  // Each upload button reports its own progress: sharing one flag showed the
  // map's pending label on the resources button.
  const [pendingUpload, setPendingUpload] = useState<'map' | 'resources' | null>(null)
  const { uploadImage } = useImageUpload(channel.id)
  const [mapError, setMapError] = useState<string | null>(null)
  const [resourcesError, setResourcesError] = useState<string | null>(null)
  const [gmOnlyResourcesError, setGmOnlyResourcesError] = useState<string | null>(null)
  const [safetyToolsError, setSafetyToolsError] = useState<string | null>(null)

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setAvatarError('Please choose an image file.')
      return
    }
    setAvatarError(null)
    try {
      const publicUrl = await uploadAvatar(file)
      if (publicUrl) setAvatarUrl(publicUrl)
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Failed to upload avatar.')
    }
  }

  const handleMapUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPendingUpload('map')
    setMapError(null)
    try {
      const publicUrl = await uploadImage(file, 'map')
      if (publicUrl) patch({ mapUrl: publicUrl })
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Failed to upload map.')
    } finally {
      setPendingUpload(null)
    }
  }

  const handleResourcesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPendingUpload('resources')
    setResourcesError(null)
    try {
      const publicUrl = await uploadImage(file, 'resources')
      if (publicUrl) patch({ resourcesUrl: publicUrl })
    } catch (err) {
      setResourcesError(err instanceof Error ? err.message : 'Failed to upload resources.')
    } finally {
      setPendingUpload(null)
    }
  }

  const inviteLink = `${window.location.origin}/join/${channel.id}?code=${channel.invite_code}`
  const publicGameLink = `${window.location.origin}/game/${channel.id}`
  // Only a saved listing has a working public page: selecting "Listed" in the
  // form does not publish until Save.
  const listingPublished = baseline.joinMode === 'approval'

  const handleCopy = async () => {
    try {
      await copyToClipboard(inviteLink)
      addToast('Invite link copied!', 'success')
    } catch (err) {
      console.error('Failed to copy', err)
      addToast('Failed to copy invite link', 'error')
    }
  }

  // #755: the link a GM posts on Reddit or a forum. It resolves to the public
  // game page, where anyone can read the listing and sign in to apply.
  const handleCopyPublicLink = async () => {
    try {
      await copyToClipboard(publicGameLink)
      addToast('Public game link copied!', 'success')
    } catch (err) {
      console.error('Failed to copy public game link', err)
      addToast('Failed to copy public game link', 'error')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // A server error from the previous attempt is stale as soon as a new one starts.
    setSaveError(null)

    // Server rejects non-http(s) URLs; fail early with an inline error, on the
    // tab that holds the offending field so it cannot fail out of sight. Every
    // URL is checked here because the form opts out of native validation —
    // otherwise a bad value in a hidden panel would block Save silently.
    const urls: Array<[string, (msg: string) => void, keyof ChannelSettingsForm]> = [
      [form.mapUrl, setMapError, 'mapUrl'],
      [form.resourcesUrl, setResourcesError, 'resourcesUrl'],
      [form.gmOnlyResourcesUrl, setGmOnlyResourcesError, 'gmOnlyResourcesUrl'],
      [form.safetyToolsUrl, setSafetyToolsError, 'safetyToolsUrl'],
    ]
    let urlError: string | null = null
    for (const [url, setError, field] of urls) {
      if (url && !isWebLink(url)) {
        urlError = 'Links must be a full web address starting with http:// or https://'
        setError(urlError)
        selectTab(tabForField(field))
        break
      }
    }
    if (urlError) return

    // Publishing requires both copy fields — the server raises the same rule and
    // the cap is enforced at input, so this is the point-of-save guard. The error
    // is derived, so it is already on screen; this only makes sure the GM is on
    // the tab that shows it.
    if (missingListingCopy) {
      selectTab('listing')
      return
    }

    setIsSubmitting(true)

    try {
      const hashedPassword = form.newPassword ? await hashPassword(form.newPassword) : null

      // Password only sent when the GM toggled "Change Password"; a blank
      // new password clears the existing one.
      const { error: updateError } = await updateChannelSettings({
        p_channel_id: channel.id,
        p_name: form.name,
        p_game_system: form.gameSystem,
        p_map_url: form.mapUrl || undefined,
        p_resources_url: form.resourcesUrl || undefined,
        p_safety_tools_url: form.safetyToolsUrl || undefined,
        p_gm_only_resources_url: form.gmOnlyResourcesUrl || undefined,
        p_password_hash: form.changePassword ? (hashedPassword?.hash ?? undefined) : undefined,
        p_password_salt: form.changePassword ? (hashedPassword?.salt ?? undefined) : undefined,
        p_clear_password: form.changePassword && !form.newPassword,
        // Only write safety text once the read has settled: while it is
        // pending or after it failed the form holds blanks, and the server's
        // COALESCE would turn those into lost Lines & Veils.
        p_safety_lines: safetyVisited && safetyLoaded ? form.safetyLines : undefined,
        p_safety_veils: safetyVisited && safetyLoaded ? form.safetyVeils : undefined,
        p_join_mode: form.joinMode,
        p_description: form.description || undefined,
        p_constraints: form.constraints || undefined,
        p_application_prompt: form.applicationPrompt || undefined,
      })

      if (updateError) throw updateError

      // The funnel event fires on the transition, not on every later edit.
      // Compared against the last saved mode so staying open cannot re-fire it.
      if (form.joinMode === 'approval' && baseline.joinMode !== 'approval') {
        trackEvent('listing_publish', { game_system: form.gameSystem })
      }

      // Keep the dialog open on the same tab; only what the server accepted
      // becomes the new baseline. The password was just applied, so a second
      // save must not send it again.
      if (form.changePassword) setPasswordSaved(form.newPassword.length > 0)
      const saved = { ...form, changePassword: false, newPassword: '' }
      const safetySent = safetyVisited && safetyLoaded
      setForm(prev => ({ ...saved, safetyLines: prev.safetyLines, safetyVeils: prev.safetyVeils }))
      // Only what this save actually sent becomes the baseline; unsent Safety
      // text stays dirty, so closing still asks before dropping it.
      setBaseline(prev => ({
        ...saved,
        safetyLines: safetySent ? saved.safetyLines : prev.safetyLines,
        safetyVeils: safetySent ? saved.safetyVeils : prev.safetyVeils,
      }))
      setShowPassword(false)
      setSaveError(null)
      setMapError(null)
      setResourcesError(null)
      setGmOnlyResourcesError(null)
      setSafetyToolsError(null)

      addToast('Channel settings saved successfully', 'success')
      refreshOnCloseRef.current = true
    } catch (err) {
      console.error('Error updating channel:', err)
      // One surface: the dialog stays open and the inline alert reports the
      // failure, so an identical toast would say it twice.
      setSaveError(toError(err).message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleExport = async () => {
    try {
setIsSubmitting(true)

      const messages = await fetchChannelMessages(channel.id)

      let markdown = `# Chat Log for ${channel.name}\n\n`
      for (const msg of messages) {
        const date = new Date(msg.created_at).toLocaleString()
        const sender = msg.npc_name || msg.sender?.display_name || 'System/Unknown'
        markdown += `**[${date}] ${sender}:**\n${msg.content}\n\n`
      }

      const blob = new Blob([markdown], { type: 'text/markdown' })
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${channel.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_export.md`
      a.click()
      window.URL.revokeObjectURL(url)
      addToast('Chat exported successfully', 'success')
    } catch (err) {
      console.error('Failed to export:', err)
      addToast('Failed to export channel.', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleArchive = async () => {
    setConfirmArchive(false)

    try {
      setIsSubmitting(true)
      const archiveError = await archiveChannel(channel.id)

      if (archiveError) throw archiveError
      
      onClose()
      navigate('/', { replace: true })
    } catch (err) {
      console.error('Failed to archive:', err)
      addToast('Failed to archive channel.', 'error')
      setIsSubmitting(false)
    }
  }

  const handleDecide = async (requestId: string, approve: boolean) => {
    setDecidingId(requestId)
    try {
      await decide(requestId, approve)
      // Funnel event: non-identifying, so only the decision (Phase 4).
      trackEvent('join_request_decide', { decision: approve ? 'approve' : 'reject' })
      addToast(approve ? 'Application approved' : 'Application rejected', 'success')
      // The queue refreshes in place; the caller's badge waits for close so a
      // decision cannot unmount the dialog mid-review.
      refetchRequests()
      refreshOnCloseRef.current = true
    } catch (err) {
      // decide_join_request raises player-facing copy (channel archived, applicant
      // blocked); surface it rather than a generic message.
      addToast(toError(err).message, 'error')
    } finally {
      setDecidingId(null)
    }
  }

  // Switching back to Private is destructive — it removes the listing from
  // Discover and /directory and closes anything still pending — so it goes
  // through a confirm instead of applying on tap. A channel that is not
  // currently listed (the mode was only changed in this unsaved form) has
  // nothing to remove, so it switches back without the prompt.
  const requestDelist = () => {
    if (form.joinMode === 'invite') return
    if (baseline.joinMode !== 'approval') {
      patch({ joinMode: 'invite' })
      return
    }
    setConfirmDelist(true)
  }

  const panelProps = (id: ChannelSettingsTab) => ({
    role: 'tabpanel' as const,
    id: `settings-panel-${id}`,
    'aria-labelledby': `settings-tab-${id}`,
    hidden: activeTab !== id,
  })

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-surface-800 sm:items-center sm:justify-center sm:bg-transparent sm:p-6"
    >
      <div data-testid="settings-backdrop" className="fixed inset-0 bg-surface-500 bg-opacity-75 transition-opacity dark:bg-surface-900 dark:bg-opacity-80" aria-hidden="true" onClick={requestClose}></div>

      <div data-testid="settings-sheet" className="relative flex h-full w-full flex-col overflow-hidden bg-white dark:bg-surface-800 sm:h-[80dvh] sm:max-w-3xl sm:rounded-lg sm:shadow-xl lg:max-w-5xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-surface-200 px-4 py-3 dark:border-surface-700">
          <h3 className="text-lg leading-6 font-medium text-surface-900 dark:text-surface-100" id="modal-title">
            Channel Settings
          </h3>
          <button
            type="button"
            aria-label="Close settings"
            onClick={requestClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-surface-400 hover:text-surface-600 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-surface-400 dark:hover:text-surface-300"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div
          ref={tabListRef}
          role="tablist"
          aria-label="Channel settings sections"
          tabIndex={-1}
          onKeyDown={handleTabKeyDown}
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-surface-200 px-2 pt-2 dark:border-surface-700"
        >
          {visibleTabs.map(id => {
            const selected = id === activeTab
            return (
              <button
                key={id}
                id={`settings-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`settings-panel-${id}`}
                tabIndex={selected ? 0 : -1}
                data-settings-tab={id}
                onClick={() => selectTab(id)}
                className={`${TAB_CLASS} ${selected ? TAB_ACTIVE : TAB_IDLE}`}
              >
                {TAB_LABELS[id]}
                {id === 'applications' && requests.length > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-xs font-semibold text-white dark:bg-primary-500"
                    >
                      {requests.length}
                    </span>
                    <span className="sr-only">
                      {`, ${requests.length} pending application${requests.length === 1 ? '' : 's'}`}
                    </span>
                  </>
                )}
                {tabDirty(id) && (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-1.5 inline-block h-2 w-2 rounded-full bg-primary-500 dark:bg-primary-400"
                    />
                    <span className="sr-only"> unsaved changes</span>
                  </>
                )}
              </button>
            )
          })}
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <fieldset
            ref={bodyRef}
            disabled={isSubmitting}
            data-testid="settings-body"
            className="min-w-0 flex-1 overflow-y-auto border-0 px-4 py-4 lg:px-6"
          >
            <div {...panelProps('general')}>
              <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:gap-y-5 lg:space-y-0">
                <div className="lg:col-span-2">
                  <label className="block text-sm font-medium text-surface-700 dark:text-surface-300">Invite Link</label>
                  <div className="mt-1 flex rounded-md shadow-sm">
                    <input
                      type="text"
                      readOnly
                      value={inviteLink}
                      className="flex-1 min-w-0 block w-full px-3 py-2 rounded-none rounded-l-md sm:text-sm border-surface-300 dark:border-surface-600 bg-surface-50 dark:bg-surface-900 text-surface-500 dark:text-surface-400 border"
                    />
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center px-3 py-2 border border-l-0 border-surface-300 dark:border-surface-600 rounded-r-md bg-surface-50 dark:bg-surface-900 text-surface-500 dark:text-surface-400 sm:text-sm hover:bg-surface-100 dark:hover:bg-surface-700"
                    >
                      Copy
                    </button>
                  </div>
                </div>

                <div className="flex items-center space-x-4 lg:col-span-2">
                  <div className="flex-shrink-0">
                    {avatarUrl ? (
                      <SignedImg
                        src={avatarUrl}
                        alt="Channel avatar"
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-full object-cover"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center text-primary-500 dark:text-primary-400 text-lg font-medium">
                        {(form.name[0] || '#').toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <label htmlFor="channelAvatar" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Channel Avatar</label>
                    <p className="text-xs text-surface-400 dark:text-surface-400 mt-0.5 mb-1">Shown in the channel list and header.</p>
                    <input
                      type="file"
                      id="channelAvatar"
                      accept="image/*"
                      disabled={uploading || !uploadEnabled || settingsLoading}
                      onChange={handleAvatarChange}
                      className="block min-h-11 w-full text-sm text-surface-500 dark:text-surface-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-primary-50 dark:file:bg-primary-950 file:text-primary-700 dark:file:text-primary-300 hover:file:bg-primary-100 dark:hover:file:bg-primary-900 disabled:opacity-50"
                    />
                    {uploading && <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">Uploading...</p>}
                    {!uploadEnabled && !settingsLoading && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Image uploads are disabled by the server admin.</p>
                    )}
                    {avatarError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{avatarError}</p>}
                  </div>
                </div>

                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Channel Name</label>
                  <input
                    type="text"
                    id="name"
                    required
                    maxLength={MAX_CHANNEL_NAME_LENGTH}
                    value={form.name}
                    onChange={(e) => patch({ name: e.target.value })}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                  />
                </div>

                <div>
                  <label htmlFor="gameSystem" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Game System</label>
                  <select
                    id="gameSystem"
                    value={form.gameSystem}
                    onChange={(e) => patch({ gameSystem: e.target.value })}
                    className="bg-white dark:bg-surface-800 mt-1 block min-h-11 w-full pl-3 pr-10 py-2 text-base border-surface-300 dark:border-surface-600 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm rounded-md border"
                  >
                    {GAME_SYSTEM_OPTIONS.map(sys => (
                      <option key={sys.id} value={sys.id}>{sys.name}</option>
                    ))}
                  </select>
                </div>

                <div className="pt-2 lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                      Channel Password
                    </label>
                    {!form.changePassword && (
                      <button
                        type="button"
                        onClick={() => patch({ changePassword: true })}
                        className="inline-flex min-h-11 items-center text-xs text-primary-600 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-200"
                      >
                        Change Password
                      </button>
                    )}
                  </div>
                  {form.changePassword ? (
                    <div className="relative mt-1">
                      <input
                        type={showPassword ? "text" : "password"}
                        id="password"
                        value={form.newPassword}
                        onChange={(e) => patch({ newPassword: e.target.value })}
                        className="bg-white dark:bg-surface-800 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border pr-10"
                        placeholder="Leave blank to remove password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-surface-400 dark:text-surface-400 hover:text-surface-600 dark:hover:text-surface-400 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                          </svg>
                        ) : (
                          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1 text-sm text-surface-500 dark:text-surface-400 italic">
                      {passwordSaved ? 'Password is set (hidden)' : 'No password currently set'}
                    </div>
                  )}
                </div>

                <div className="mt-8 border-t border-surface-200 pt-6 dark:border-surface-700 lg:col-span-2 lg:mt-0">
                  <h4 className="text-sm font-medium text-surface-900 dark:text-surface-100 mb-4">Advanced Actions</h4>
                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={isSubmitting}
                      className="w-full inline-flex justify-center rounded-md border border-surface-300 dark:border-surface-600 shadow-sm px-4 py-2 bg-white dark:bg-surface-800 text-base font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 sm:text-sm disabled:opacity-50 transition-colors"
                    >
                      Export Chat to Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmArchive(true)}
                      disabled={isSubmitting}
                      className="w-full inline-flex justify-center rounded-md border border-red-300 dark:border-red-700 shadow-sm px-4 py-2 bg-red-50 dark:bg-red-950 text-base font-medium text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:text-sm disabled:opacity-50 transition-colors"
                    >
                      Archive Channel
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div {...panelProps('resources')}>
              <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:gap-y-5 lg:space-y-0">
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="mapUrl" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Map URL</label>
                    <label className="inline-flex min-h-11 items-center text-xs text-primary-600 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-200 cursor-pointer font-medium rounded focus-within:ring-2 focus-within:ring-primary-500 disabled:opacity-50">
                      <input
                        type="file"
                        accept="image/*"
                        aria-label="Upload map image"
                        disabled={pendingUpload !== null || !uploadEnabled || settingsLoading}
                        onChange={handleMapUpload}
                        className="sr-only"
                      />
                      {pendingUpload === 'map' ? 'Uploading...' : 'Upload image'}
                    </label>
                  </div>
                  <input
                    type="url"
                    id="mapUrl"
                    maxLength={MAX_URL_LENGTH}
                    value={form.mapUrl}
                    onChange={(e) => patch({ mapUrl: e.target.value })}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                    placeholder="https://owlbear.rodeo/..."
                  />
                  {mapError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{mapError}</p>}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="resourcesUrl" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Resources URL</label>
                    <label className="inline-flex min-h-11 items-center text-xs text-primary-600 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-200 cursor-pointer font-medium rounded focus-within:ring-2 focus-within:ring-primary-500 disabled:opacity-50">
                      <input
                        type="file"
                        accept="image/*"
                        aria-label="Upload resources image"
                        disabled={pendingUpload !== null || !uploadEnabled || settingsLoading}
                        onChange={handleResourcesUpload}
                        className="sr-only"
                      />
                      {pendingUpload === 'resources' ? 'Uploading...' : 'Upload image'}
                    </label>
                  </div>
                  <input
                    type="url"
                    id="resourcesUrl"
                    maxLength={MAX_URL_LENGTH}
                    value={form.resourcesUrl}
                    onChange={(e) => patch({ resourcesUrl: e.target.value })}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                    placeholder="https://drive.google.com/..."
                  />
                  {resourcesError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{resourcesError}</p>}
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="gmOnlyResourcesUrl" className="block text-sm font-medium text-surface-700 dark:text-surface-300">GM-Only Resources URL</label>
                  <input
                    type="url"
                    id="gmOnlyResourcesUrl"
                    maxLength={MAX_URL_LENGTH}
                    value={form.gmOnlyResourcesUrl}
                    onChange={(e) => {
                      patch({ gmOnlyResourcesUrl: e.target.value })
                      setGmOnlyResourcesError(null)
                    }}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                    placeholder="https://lorekeeper.app/..."
                  />
                  {gmOnlyResourcesError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{gmOnlyResourcesError}</p>}
                </div>
              </div>
            </div>

            <div {...panelProps('safety')}>
              <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:gap-y-5 lg:space-y-0">
                {safetyLoading ? (
                  <p role="status" className="text-sm text-surface-500 dark:text-surface-400 lg:col-span-2">
                    Loading safety tools…
                  </p>
                ) : !safetyLoaded && (
                  <p role="alert" className="text-sm text-amber-600 dark:text-amber-400 lg:col-span-2">
                    Safety tools couldn't be loaded, so Lines and Veils won't be saved.
                    Close and reopen settings to try again.
                  </p>
                )}
                <div>
                  <label htmlFor="safetyLines" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Lines</label>
                  <textarea
                    id="safetyLines"
                    maxLength={MAX_SAFETY_TEXT_LENGTH}
                    value={form.safetyLines}
                    onChange={(e) => patch({ safetyLines: e.target.value })}
                    rows={3}
                    placeholder="Hard limits the group agrees never to cross (one per line)."
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                  />
                </div>
                <div>
                  <label htmlFor="safetyVeils" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Veils</label>
                  <textarea
                    id="safetyVeils"
                    maxLength={MAX_SAFETY_TEXT_LENGTH}
                    value={form.safetyVeils}
                    onChange={(e) => patch({ safetyVeils: e.target.value })}
                    rows={3}
                    placeholder="Topics that happen off-screen when they come up (one per line)."
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label htmlFor="safetyToolsUrl" className="block text-sm font-medium text-surface-700 dark:text-surface-300">Safety Tools URL</label>
                  <input
                    type="url"
                    id="safetyToolsUrl"
                    maxLength={MAX_URL_LENGTH}
                    value={form.safetyToolsUrl}
                    onChange={(e) => patch({ safetyToolsUrl: e.target.value })}
                    className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border"
                    placeholder="https://docs.google.com/document/d/..."
                  />
                  <p className="mt-1 text-xs text-surface-400 dark:text-surface-400">
                    Shown as a menu item for all players in the sidebar, like the other URL fields.
                  </p>
                  {safetyToolsError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{safetyToolsError}</p>}
                </div>
              </div>
            </div>

            <div {...panelProps('listing')}>
              <div className="space-y-4">
                {/* Discovery / listing (#674, #773). One switch is the whole
                    model: join_mode is a two-state axis, so on = approval. */}
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h4 id="listing-toggle-label" className="text-sm font-medium text-surface-900 dark:text-surface-100">
                      List this game publicly
                    </h4>
                    <p id="listing-toggle-hint" className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                      Your game appears in the Lobby's Discover tab and on the public directory, where
                      anyone can read its description. Players apply and you approve; messages and
                      player details always stay inside the channel.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={listed}
                    aria-labelledby="listing-toggle-label"
                    aria-describedby="listing-toggle-hint"
                    disabled={listingLocked}
                    onClick={() => {
                      if (listed) requestDelist()
                      else patch({ joinMode: 'approval' })
                    }}
                    className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${listed ? 'bg-primary-600' : 'bg-surface-200 dark:bg-surface-700'}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out dark:bg-surface-800 ${listed ? 'translate-x-5' : 'translate-x-0'}`}
                    />
                  </button>
                </div>

                {/* One hint slot: the takedown reason wins over "turn it on". */}
                {listingLocked ? (
                  <p className="rounded-md bg-surface-100 px-3 py-2 text-xs text-surface-600 dark:bg-surface-900 dark:text-surface-400">
                    A server admin removed this listing, so it can't be re-listed. Contact them if you
                    think that's a mistake.
                  </p>
                ) : !listed && (
                  <p className="rounded-md bg-surface-100 px-3 py-2 text-xs text-surface-600 dark:bg-surface-900 dark:text-surface-400">
                    Turn on <strong>List this game publicly</strong> to edit these. What you have written
                    is kept, so nothing is lost while the game is private.
                  </p>
                )}

                <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:gap-y-5 lg:space-y-0">
                  <div className="lg:col-span-2">
                    <label htmlFor="publicGameLink" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                      Public game link
                    </label>
                    <div className="mt-1 flex rounded-md shadow-sm">
                      {/* The URL is withheld while private: /game/<id> would 404. */}
                      <input
                        type="text"
                        id="publicGameLink"
                        readOnly
                        disabled={!listed}
                        value={listed ? publicGameLink : ''}
                        className="flex-1 min-w-0 block w-full px-3 py-2 rounded-none rounded-l-md sm:text-sm border-surface-300 dark:border-surface-600 bg-surface-50 dark:bg-surface-900 text-surface-500 dark:text-surface-400 border disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={handleCopyPublicLink}
                        disabled={!listed || !listingPublished}
                        className="inline-flex items-center px-3 py-2 border border-l-0 border-surface-300 dark:border-surface-600 rounded-r-md bg-surface-50 dark:bg-surface-900 text-surface-500 dark:text-surface-400 sm:text-sm hover:bg-surface-100 dark:hover:bg-surface-700 disabled:opacity-50 disabled:hover:bg-surface-50 dark:disabled:hover:bg-surface-900"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-surface-400 dark:text-surface-400">
                      {!listed
                        ? 'The public game link appears once this game is listed.'
                        : listingPublished
                          ? 'Share this anywhere — anyone can open it, read your listing, and sign in to apply.'
                          : 'Save the listing to publish this link.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="listingDescription" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                      Description
                    </label>
                    <textarea
                      id="listingDescription"
                      rows={4}
                      maxLength={MAX_LISTING_TEXT_LENGTH}
                      value={form.description}
                      disabled={!listed}
                      onChange={(e) => patch({ description: e.target.value })}
                      className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border disabled:opacity-50"
                    />
                    <p className="mt-1 text-xs text-surface-400 dark:text-surface-400">
                      What the game is about. Links become clickable. {MAX_LISTING_TEXT_LENGTH - form.description.length} characters left.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="listingConstraints" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                      What you expect
                    </label>
                    <textarea
                      id="listingConstraints"
                      rows={4}
                      maxLength={MAX_LISTING_TEXT_LENGTH}
                      value={form.constraints}
                      disabled={!listed}
                      onChange={(e) => patch({ constraints: e.target.value })}
                      className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border disabled:opacity-50"
                    />
                    <p className="mt-1 text-xs text-surface-400 dark:text-surface-400">
                      Posting pace, tone, safety expectations. Links become clickable. {MAX_LISTING_TEXT_LENGTH - form.constraints.length} characters left.
                    </p>
                  </div>

                  <div className="lg:col-span-2">
                    <label htmlFor="listingPrompt" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
                      Application prompt (optional)
                    </label>
                    <input
                      id="listingPrompt"
                      type="text"
                      maxLength={MAX_APPLICATION_PROMPT_LENGTH}
                      value={form.applicationPrompt}
                      disabled={!listed}
                      onChange={(e) => patch({ applicationPrompt: e.target.value })}
                      placeholder="Why do you want to join?"
                      className="bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border disabled:opacity-50"
                    />
                  </div>

                  {listed && (
                    <p className="rounded-md bg-surface-100 px-3 py-2 text-xs text-surface-600 dark:bg-surface-900 dark:text-surface-400 lg:col-span-2">
                      Publicly listed and search-engine indexable. Only your description and expectations
                      are shown publicly — never messages or player details.
                    </p>
                  )}
                </div>

                {missingListingCopy && (
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    A listed channel needs both a description and constraints.
                  </p>
                )}
              </div>
            </div>

            <div {...panelProps('applications')}>
              <h5 className="text-sm font-medium text-surface-900 dark:text-surface-100">
                Join requests ({requests.length})
              </h5>

              {requestsLoading ? (
                <p className="mt-2 text-sm text-surface-500 dark:text-surface-400" role="status">Loading requests…</p>
              ) : requestsError ? (
                <div className="mt-2 flex items-center gap-3 text-sm text-red-600 dark:text-red-400" role="alert">
                  <span>Couldn't load requests.</span>
                  <button type="button" onClick={refetchRequests} className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline">
                    Retry
                  </button>
                </div>
              ) : requests.length === 0 ? (
                <p className="mt-2 text-sm text-surface-500 dark:text-surface-400">No pending requests.</p>
              ) : (
                <ul className="mt-2 divide-y divide-surface-200 dark:divide-surface-700">
                  {requests.map((request) => (
                    <li key={request.id} className="py-3">
                      {/* Stacked on a phone (name, answer, date, then full-width
                          buttons); side by side once the sheet has room (#773). */}
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-medium text-surface-900 dark:text-surface-100">
                            {request.character_name}
                          </p>
                          {request.message && (
                            <p className="mt-1 break-words whitespace-pre-wrap text-sm text-surface-600 dark:text-surface-300">
                              {request.message}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-surface-400 dark:text-surface-400">
                            Applied {channelTimestamp(request.created_at)}
                          </p>
                        </div>
                        {/* The buttons centre their own labels: the flex default
                            stretches the text to the top of the 44px touch
                            target (#722). */}
                        <div className="flex gap-2 sm:flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleDecide(request.id, true)}
                            disabled={decidingId !== null}
                            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-transparent bg-primary-600 px-3 text-sm font-medium text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 sm:flex-none"
                          >
                            {decidingId === request.id ? 'Working…' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecide(request.id, false)}
                            disabled={decidingId !== null}
                            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-surface-300 px-3 text-sm font-medium text-surface-700 hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 sm:flex-none dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </fieldset>

          {saveError && (
            <p role="alert" className="px-4 pt-3 text-sm text-red-600 dark:text-red-400">{saveError}</p>
          )}

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-surface-200 px-4 py-3 dark:border-surface-700 sm:flex-row sm:justify-end sm:gap-3">
            <button
              type="button"
              onClick={requestClose}
              disabled={isSubmitting}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-surface-300 bg-white px-4 text-base font-medium text-surface-700 transition-colors hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 sm:w-auto sm:text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || pendingUpload !== null || !form.name.trim()}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-transparent bg-primary-600 px-4 text-base font-medium text-white shadow-sm transition-colors hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 sm:w-auto sm:text-sm"
            >
              {isSubmitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      {confirmDelist && (
        <ConfirmDialog
          title="Remove this listing?"
          description={
            requests.length > 0
              ? `The channel leaves Discover and the public directory, its ${requests.length} pending application${requests.length === 1 ? '' : 's'} ${requests.length === 1 ? 'is' : 'are'} closed, and it stops taking new ones. Existing members stay.`
              : 'The channel leaves Discover and the public directory, stops taking applications, and any pending applications it has are closed. Existing members stay.'
          }
          confirmLabel="Remove listing"
          onConfirm={() => {
            setConfirmDelist(false)
            patch({ joinMode: 'invite' })
          }}
          onClose={() => setConfirmDelist(false)}
        />
      )}

      {confirmDiscard && (
        <ConfirmDialog
          title="Discard changes?"
          description="Your edits to this channel's settings will be lost."
          confirmLabel="Discard"
          onConfirm={() => {
            setConfirmDiscard(false)
            closeDialog()
          }}
          onClose={() => setConfirmDiscard(false)}
        />
      )}

      {confirmArchive && (
        <ConfirmDialog
          title="Archive this channel?"
          description="The channel becomes read-only for everyone. Remember to export the chat history first!"
          confirmLabel="Archive"
          onConfirm={handleArchive}
          onClose={() => setConfirmArchive(false)}
        />
      )}
    </div>
  )
}
