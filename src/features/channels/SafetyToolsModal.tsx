import { useRef } from 'react'
import { useSafetyTools } from './useSafetyTools'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../hooks/useFocusTrap'

interface SafetyToolsModalProps {
  channelId: string
  safetyToolsUrl?: string | null
  isGM: boolean
  onClose: () => void
}

export function SafetyToolsModal({ channelId, safetyToolsUrl, isGM, onClose }: SafetyToolsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useEscapeToClose(onClose)
  useFocusTrap(dialogRef)
  const { safetyTools, loading, error, refetch } = useSafetyTools(channelId)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-600 bg-opacity-75 dark:bg-gray-900 dark:bg-opacity-80">
      <div className="fixed inset-0" aria-hidden="true" onClick={onClose}></div>
      <div
        ref={dialogRef}
        className="relative bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg mx-4 p-6 max-h-[80vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Safety tools"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Safety Tools</h3>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-gray-400 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-400"
            aria-label="Close safety tools"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {safetyToolsUrl && (
          <a
            href={safetyToolsUrl}
            target="_blank"
            rel="noreferrer"
            className="block mb-4 px-4 py-2.5 rounded-md bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800 text-sm font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors"
          >
            Open Safety Tools Doc
          </a>
        )}

        {loading ? (
          <div className="animate-pulse space-y-4 py-1">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
          </div>
        ) : error ? (
          <div className="space-y-3" role="alert">
            <p className="text-sm text-red-600 dark:text-red-400">
              Couldn't load the safety tools for this game.
            </p>
            <button
              type="button"
              onClick={refetch}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-2">Lines</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-wrap">
                {safetyTools?.lines
                  ? safetyTools.lines
                  : 'No Lines set. These are the hard limits everyone agrees never to cross.'}
              </p>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-2">Veils</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-wrap">
                {safetyTools?.veils
                  ? safetyTools.veils
                  : 'No Veils set. These are the topics that happen "off-screen" when they come up.'}
              </p>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-2">X-Card</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Anyone can press the X-Card button at any time. It privately flags the current scene to the GM
                without revealing who pressed it.
              </p>
            </div>
            {isGM && (
              <p className="text-xs text-gray-400 dark:text-gray-400 italic">
                Edit Lines &amp; Veils in Channel Settings (GM).
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
