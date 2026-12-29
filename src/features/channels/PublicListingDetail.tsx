import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomSheet } from '../../components/BottomSheet'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { LinkifiedText } from '../../components/LinkifiedText'
import { ReportPromptSheet } from '../../components/ReportPromptSheet'
import { useToast } from '../../contexts/ToastContext'
import { copyToClipboard } from '../../lib/clipboard'
import { toError } from '../../lib/errors'
import { trackEvent } from '../../lib/analytics'
import { ROUTES } from '../../lib/publicRoutes'
import { MAX_LISTING_REPORT_REASON_LENGTH } from '../../constants'
import { channelTimestamp, gameSystemLabel } from './lobbyFormat'
import { usePublicChannelApply } from './usePublicChannelApply'
import { useReportChannelListing } from './useReportChannelListing'

// Mirrors the server caps: request_to_join_channel truncates the name at 20 and
// rejects an answer over 1000 characters.
const MAX_CHARACTER_NAME_LENGTH = 20
const MAX_ANSWER_LENGTH = 1000

const FIELD_CLASS =
  'bg-white dark:bg-surface-800 mt-1 block w-full border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm px-3 py-2 border'

interface PublicListingDetailProps {
  channelId: string
  /** The card's game system, so listing_open does not wait for the fetch. */
  gameSystem: string | null
  /** Present in the Discover bottom sheet; absent on the /game/:id page. */
  onClose?: () => void
}

/**
 * Discover listing detail (#674): the GM-authored copy, the activity line, and
 * the apply / pending / already-member states. Blocked callers get no row from
 * get_public_channel, so they only ever see the error state.
 *
 * Shared by the Discover bottom sheet and the shareable /game/:id page (#755),
 * so a signed-in visitor sees the same states from a shared link. Without
 * onClose it renders as page content instead of a sheet.
 */
export function PublicListingDetail({ channelId, gameSystem, onClose }: PublicListingDetailProps) {
  const { detail, loading, error, busy, refetch, apply, withdraw } = usePublicChannelApply(channelId)
  const { addToast } = useToast()
  const { reportChannelListing } = useReportChannelListing()
  const [characterName, setCharacterName] = useState('')
  const [answer, setAnswer] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const applicationPrompt = detail?.application_prompt?.trim() || null
  const hasPrompt = applicationPrompt !== null
  const isDirty = characterName.trim() !== '' || answer.trim() !== ''

  // The sheet's Escape, backdrop and close button all land here, so a typed
  // application is never lost by an accidental tap. The /game/:id page has no
  // close path, so requestClose is inert without onClose.
  const requestClose = () => {
    if (!onClose || busy) return
    if (!isDirty) {
      onClose()
      return
    }
    setConfirmDiscard(true)
  }

  // One listing_open per opened card. Depends on the id (not the fetched row) so
  // a refetch does not re-fire it.
  useEffect(() => {
    trackEvent('listing_open', { game_system: gameSystem ?? 'none' })
  }, [channelId, gameSystem])

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = characterName.trim()
    const trimmedAnswer = answer.trim()
    if (!name || (hasPrompt && !trimmedAnswer)) return
    try {
      await apply(name, trimmedAnswer)
      // Sent: drop the draft so a later close is not mistaken for losing it.
      setCharacterName('')
      setAnswer('')
      trackEvent('listing_apply_submit', { game_system: gameSystem ?? 'none' })
      addToast('Application sent')
    } catch (err) {
      // rpc() rejects with a plain PostgrestError, not an Error, so normalize
      // it to read the server's message ("channel is full", cap rejections).
      addToast(toError(err).message, 'error')
    }
  }

  const handleWithdraw = async () => {
    if (!detail?.pending_request_id) return
    try {
      await withdraw(detail.pending_request_id)
      addToast('Application withdrawn')
    } catch (err) {
      addToast(toError(err).message, 'error')
    }
  }

  // The shareable URL is the whole point of #755: a GM posts this outside the
  // app, and it resolves to the public game page rather than the invite flow.
  const handleCopyPublicLink = async () => {
    try {
      await copyToClipboard(`${window.location.origin}/game/${channelId}`)
      addToast('Public game link copied!', 'success')
    } catch (err) {
      console.error('Failed to copy', err)
      addToast('Failed to copy public game link', 'error')
    }
  }

  const lastPlayed = channelTimestamp(detail?.last_message_at)
  const memberCount = detail?.member_count ?? 0

  // report_channel_listing raises on every refusal (own listing, already open
  // report), so its message is what the reporter needs to see.
  const handleReport = async (reason: string) => {
    // The sheet disables Submit while busy, so this only guards a programmatic
    // double call (the RPC refuses the second as a duplicate).
    if (reportBusy) return
    // The server trims and rejects an empty reason; refuse it here so the
    // reporter gets the answer immediately instead of after a round-trip.
    const trimmed = reason.trim()
    if (!trimmed) {
      addToast('Enter a reason.', 'error')
      return
    }
    setReportBusy(true)
    try {
      const reportError = await reportChannelListing(channelId, trimmed)
      if (reportError) throw reportError
      addToast('Thanks — the report is with the server admin. You can message the server admin directly from Messages → Message Admin.', 'success')
      setReportOpen(false)
    } catch (err) {
      addToast(toError(err).message, 'error')
    } finally {
      setReportBusy(false)
    }
  }

  const content = loading ? (
    <div className="flex justify-center items-center h-32" role="status" aria-label="Loading listing">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 dark:border-primary-500"></div>
    </div>
  ) : error ? (
    <div
      role="alert"
      className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-md px-4 py-3 text-sm text-red-700 dark:text-red-400 flex items-center gap-3"
    >
      <span>Couldn't load this listing.</span>
      <button
        type="button"
        onClick={() => void refetch()}
        className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline"
      >
        Retry
      </button>
    </div>
  ) : !detail ? (
    // No row is not a failure: the game stopped being listed, was archived or
    // taken down, or the link is wrong. Retry cannot help.
    <div className="rounded-md border border-surface-200 bg-white p-6 text-center dark:border-surface-700 dark:bg-surface-800">
      <p className="text-sm text-surface-600 dark:text-surface-300">This game isn&apos;t listed.</p>
      {!onClose && (
        <Link
          to={ROUTES.directory}
          className="mt-2 inline-flex items-center min-h-11 text-sm font-semibold text-primary-700 dark:text-primary-300 hover:underline"
        >
          Browse games looking for players
        </Link>
      )}
    </div>
  ) : (
    <div className="space-y-4">
      <p className="text-sm text-surface-500 dark:text-surface-400">
        {gameSystemLabel(detail.game_system)} · {memberCount} {memberCount === 1 ? 'member' : 'members'}
        {lastPlayed ? ` · Last played ${lastPlayed}` : ''}
      </p>

      {detail.description && (
        <div>
          <h4 className="text-sm font-medium text-surface-900 dark:text-surface-100">About this game</h4>
          <p className="mt-1 whitespace-pre-wrap text-sm text-surface-600 dark:text-surface-300"><LinkifiedText text={detail.description} /></p>
        </div>
      )}

      {detail.constraints && (
        <div>
          <h4 className="text-sm font-medium text-surface-900 dark:text-surface-100">What the GM expects</h4>
          <p className="mt-1 whitespace-pre-wrap text-sm text-surface-600 dark:text-surface-300"><LinkifiedText text={detail.constraints} /></p>
        </div>
      )}

      <p className="text-xs text-surface-400 dark:text-surface-400">
        Run by {detail.gm_display_name ?? 'an unknown GM'}
      </p>

      {detail.is_member ? (
        <Link
          to={`/channel/${detail.id}`}
          onClick={onClose}
          className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary-600 text-sm font-medium text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
        >
          Open channel
        </Link>
      ) : detail.pending_request_id ? (
        <div className="space-y-2">
          <p className="text-sm text-surface-600 dark:text-surface-300">
            Your application is waiting for the GM to review it.
          </p>
          <button
            type="button"
            onClick={() => setConfirmWithdraw(true)}
            disabled={busy}
            className="w-full inline-flex justify-center rounded-md border border-surface-300 dark:border-surface-600 shadow-sm px-4 py-2 bg-white dark:bg-surface-800 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
          >
            {busy ? 'Withdrawing...' : 'Withdraw application'}
          </button>
          {/* #855: withdrawing closes the request for good, so it asks first.
              Rendered inside the pending block so both the bottom sheet and the
              /game/:id page get it from one place. */}
          {confirmWithdraw && (
            <ConfirmDialog
              title="Withdraw your application?"
              description="The GM will no longer be able to approve this application. You can apply again while the game is listed."
              confirmLabel="Withdraw"
              onConfirm={() => {
                setConfirmWithdraw(false)
                void handleWithdraw()
              }}
              onClose={() => setConfirmWithdraw(false)}
            />
          )}
        </div>
      ) : (
        <form onSubmit={handleApply} className="space-y-3">
          <div>
            <label htmlFor="applyCharacterName" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
              Character name
            </label>
            <input
              id="applyCharacterName"
              type="text"
              required
              maxLength={MAX_CHARACTER_NAME_LENGTH}
              value={characterName}
              onChange={(e) => setCharacterName(e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label htmlFor="applyAnswer" className="block text-sm font-medium text-surface-700 dark:text-surface-300">
              {applicationPrompt ?? 'Your answer'}
            </label>
            <textarea
              id="applyAnswer"
              rows={4}
              required={hasPrompt}
              aria-describedby="applyAnswerHint"
              value={answer}
              onChange={(e) => {
                const next = e.target.value
                if ([...next].length <= MAX_ANSWER_LENGTH) setAnswer(next)
              }}
              className={FIELD_CLASS}
            />
            <p id="applyAnswerHint" className="mt-1 text-xs text-surface-500 dark:text-surface-400">
              Up to {MAX_ANSWER_LENGTH} characters.
            </p>
          </div>
          <button
            type="submit"
            disabled={busy || !characterName.trim() || (hasPrompt && !answer.trim())}
            className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary-600 text-sm font-medium text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
          >
            {busy ? 'Sending...' : 'Apply to join'}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => void handleCopyPublicLink()}
        className="w-full min-h-11 text-center text-xs font-medium text-surface-500 hover:text-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-surface-400 dark:hover:text-primary-400"
      >
        Copy public link
      </button>

      {/* Members (including the GM) have nothing to report here, and the
          RPC refuses a self-report anyway. */}
      {!detail.is_member && (
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="w-full min-h-11 text-center text-xs font-medium text-surface-500 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-surface-400 dark:hover:text-red-400"
        >
          Report this listing
        </button>
      )}
    </div>
  )

  const reportSheet = reportOpen && (
    <ReportPromptSheet
      title="Report this listing"
      label="Why are you reporting this listing?"
      placeholder="Describe the problem"
      maxLength={MAX_LISTING_REPORT_REASON_LENGTH}
      confirmLabel="Submit report"
      pending={reportBusy}
      onConfirm={handleReport}
      onClose={() => setReportOpen(false)}
      consequence="Reports go to the server admin. A listing that breaks the Acceptable Use Policy can be taken down. We review reports in good faith, but we can't promise a reply within a set timeframe."
      consentLabel="I understand this report goes to the server admin and the listing can be taken down."
      learnMore={
        <>
          <p>A report can&apos;t be withdrawn once it&apos;s sent.</p>
          <a
            href="/help/lobby#reporting-a-listing"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium text-primary-600 dark:text-primary-400 hover:underline focus:outline-none focus:ring-2 focus:ring-primary-500 rounded"
          >
            Read more in Help
          </a>
        </>
      }
    />
  )

  if (onClose) {
    return (
      <BottomSheet title={detail?.name ?? 'Game listing'} onClose={requestClose}>
        {content}
        {reportSheet}
        {confirmDiscard && (
          <ConfirmDialog
            title="Discard application?"
            description="Your character name and answer will be lost."
            confirmLabel="Discard"
            onConfirm={() => {
              setConfirmDiscard(false)
              onClose()
            }}
            onClose={() => setConfirmDiscard(false)}
          />
        )}
      </BottomSheet>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight text-surface-900 dark:text-surface-100">
        {detail?.name ?? 'Game listing'}
      </h1>
      {content}
      {reportSheet}
    </div>
  )
}
