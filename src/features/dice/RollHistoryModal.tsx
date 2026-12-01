import { useRef } from 'react'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useRollHistory, type RollBreakdown } from './useRollHistory'

// Mirrors the server's crit rule in build_dice_content: a d20 with exactly one
// kept die whose unmodified result is 20 (Critical Success) or 1 (Critical
// Failure). For ADV/DIS the kept die is the higher/lower of the rolled pair.
// Pool rolls never crit; pre-pool rows carry no mode and read as sum.
export function getRollCritical(
  notation: string,
  result: number,
  breakdown: RollBreakdown | undefined
): 'success' | 'failure' | null {
  if (breakdown?.mode && breakdown.mode !== 'sum') return null
  const modifier = breakdown?.modifier ?? 0
  const keptCount = (breakdown?.rolls?.length ?? 0) - (breakdown?.dropped?.length ?? 0)
  const sides = Number(notation.replace(/\s+/g, '').match(/d(\d+)/)?.[1])
  if (keptCount !== 1 || sides !== 20) return null
  const natural = result - modifier
  if (natural === 20) return 'success'
  if (natural === 1) return 'failure'
  return null
}

interface RollHistoryModalProps {
  channelId: string
  onClose: () => void
}

/**
 * Channel dice-roll history modal: every roll in the channel with roller,
 * notation, result, and success/failure highlight, newest first.
 */
export function RollHistoryModal({ channelId, onClose }: RollHistoryModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useEscapeToClose(onClose)
  useFocusTrap(dialogRef)
  const { rolls, loading, error, refetch } = useRollHistory(channelId)

  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 flex items-center justify-center p-4" aria-labelledby="modal-title" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-gray-500 bg-opacity-75 dark:bg-gray-900 dark:bg-opacity-80" aria-hidden="true" onClick={onClose}></div>

      <div className="relative w-full max-w-2xl h-[80vh] bg-white dark:bg-gray-800 rounded-lg px-4 pt-5 pb-4 text-left shadow-xl flex flex-col sm:p-6">
          <div className="flex justify-between items-center mb-4 shrink-0">
            <h3 className="text-lg leading-6 font-medium text-gray-900 dark:text-gray-100" id="modal-title">
              Roll History
            </h3>
            <button type="button" onClick={onClose} className="inline-flex min-h-11 min-w-11 items-center justify-center text-gray-400 dark:text-gray-400 hover:text-gray-500 dark:hover:text-gray-400">
              <span className="sr-only">Close</span>
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-2">
            {loading ? (
              <div className="flex justify-center py-8">
                <svg className="animate-spin h-8 w-8 text-indigo-600 dark:text-indigo-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
              </div>
            ) : error && rolls.length === 0 ? (
              // A failed first load replaces the pane; a failed background
              // refresh keeps the rolls and shows the banner above them.
              <div className="flex flex-col items-center gap-2 py-8" role="alert">
                <p className="text-center text-red-600 dark:text-red-400">{error}</p>
                <button
                  type="button"
                  onClick={refetch}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Retry
                </button>
              </div>
            ) : rolls.length === 0 ? (
              <p className="text-center text-gray-500 dark:text-gray-400 py-8">No dice rolls yet.</p>
            ) : (
              <>
                {error && (
                  <div className="mb-3 flex items-center gap-3 text-sm text-red-600 dark:text-red-400" role="alert">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={refetch}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline"
                    >
                      Retry
                    </button>
                  </div>
                )}
                <ul className="space-y-4">
                {rolls.map(roll => {
                  const bd = roll.breakdown
                  const crit = getRollCritical(roll.notation, roll.result, bd)
                  // Pool modes carry no meaningful total: raw pools show
                  // their faces, success pools a labeled count + target.
                  const successCount = bd?.mode === 'successes' ? (bd.successes ?? roll.result) : null
                  return (
                    <li key={roll.id} className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
                      <div className="flex justify-between items-start mb-2">
                        <span className="font-medium text-sm text-gray-900 dark:text-gray-100">
                          {roll.roller?.character_name || 'Unknown User'}
                          {roll.sub_channel_name && (
                            <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[0.625rem] font-semibold uppercase tracking-wide bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200">
                              {roll.sub_channel_name}
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">{new Date(roll.created_at).toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">Notation</div>
                          <div className="font-mono text-sm text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 px-2 py-0.5 rounded">{roll.notation}</div>
                        </div>
                        <div className="text-right min-w-0">
                          <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">Result</div>
                          {bd?.mode === 'pool' ? (
                            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100 break-words">{bd.rolls?.join(', ')}</div>
                          ) : successCount !== null ? (
                            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{successCount} {successCount === 1 ? 'success' : 'successes'}{bd?.target != null ? ` (≥${bd.target})` : ''}</div>
                          ) : (
                            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{roll.result}</div>
                          )}
                          {crit && (
                            <div className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase ${crit === 'success' ? 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-300' : 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-300'}`}>
                              {crit === 'success' ? 'Critical Success' : 'Critical Failure'}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 text-xs text-gray-600 dark:text-gray-400 border-t border-gray-200 dark:border-gray-700 pt-2 flex flex-wrap gap-x-4">
                        <div><span className="font-semibold">Rolls:</span> [{bd?.rolls?.join(', ')}]</div>
                        {bd?.dropped && bd.dropped.length > 0 && (
                          <div className="text-red-500 dark:text-red-400"><span className="font-semibold">Dropped:</span> [{bd.dropped.join(', ')}]</div>
                        )}
                        {bd?.modifier !== undefined && bd.modifier !== 0 && (
                          <div><span className="font-semibold">Modifier:</span> {bd.modifier > 0 ? `+${bd.modifier}` : bd.modifier}</div>
                        )}
                      </div>
                    </li>
                  )
                })}
                </ul>
              </>
            )}
          </div>
        </div>
    </div>
  )
}
