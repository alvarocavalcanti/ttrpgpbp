import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { SignedImg } from '../../components/SignedImg'
import { ImageViewerModal } from '../../components/ImageViewerModal'
import { useChannelMedia } from '../../hooks/useChannelMedia'

interface ChannelMediaPanelProps {
  channelId: string
  /**
   * Room ids whose images are safe to reuse here: every room visible to
   * everyone plus the room the composer is in (see mediaRoomIdsFor).
   */
  roomIds: string[]
  /**
   * Whether selection/insertion is offered. True only for the GM of a
   * non-archived channel; players and archived channels are browse-only.
   */
  canInsert: boolean
  /** Append one `![](path)` line per path at the composer cursor. */
  onInsert: (paths: string[]) => void
  onClose: () => void
}

// Channel Media browser (#465). Everyone can browse the channel's message
// images and open one fullscreen; the GM of a live channel can additionally
// multi-select and insert them into the composer. No delete, no upload.
export function ChannelMediaPanel({ channelId, roomIds, canInsert, onInsert, onClose }: ChannelMediaPanelProps) {
  const { items, loading, error, partialError, refetch } = useChannelMedia(channelId, roomIds)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [viewing, setViewing] = useState<{ src: string; alt: string } | null>(null)

  // A channel switch must not carry selections into the new channel's grid.
  useEffect(() => {
    setSelected(new Set())
  }, [channelId])

  // A reload can drop a room (visibility change, live update): prune selections
  // that are no longer listed, so a path that returns later is not silently
  // checked, and the Insert count only ever reflects images that can be inserted.
  useEffect(() => {
    setSelected(prev => {
      if (prev.size === 0) return prev
      const listed = new Set(items.map(i => i.path))
      const next = new Set([...prev].filter(path => listed.has(path)))
      return next.size === prev.size ? prev : next
    })
  }, [items])

  const toggle = (path: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  // Only count what is still listed: the room set can change under an open
  // sheet, and a path that vanished must not inflate the Insert label.
  const visibleSelected = items.filter(i => selected.has(i.path))

  const insertSelected = () => {
    if (visibleSelected.length) onInsert(visibleSelected.map(i => i.path))
    onClose()
  }

  return (
    <>
      <BottomSheet title="Channel Media" onClose={onClose}>
        {loading && (
          <div className="flex justify-center py-10">
            <div
              className="h-8 w-8 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600 dark:border-primary-800 dark:border-t-primary-400"
              role="status"
              aria-label="Loading channel media"
            />
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
            <p className="text-sm text-red-700 dark:text-red-400">Couldn't load channel media.</p>
            <button
              type="button"
              onClick={refetch}
              className="inline-flex items-center justify-center min-h-11 rounded-md border border-red-300 dark:border-red-700 px-3 py-1.5 text-sm font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && partialError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300"
          >
            <span>Some room images couldn't be loaded.</span>
            <button
              type="button"
              onClick={refetch}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-amber-300 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && !partialError && items.length === 0 && (
          <p className="py-10 text-center text-sm text-surface-500 dark:text-surface-400">
            No images yet. Images shared in Main and in rooms will show up here.
          </p>
        )}

        {!loading && !error && items.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {items.map(item => (
              <div key={item.path} className="relative">
                <button
                  type="button"
                  onClick={() => setViewing({ src: item.path, alt: 'Channel image' })}
                  aria-label="View image fullscreen"
                  className="block w-full rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <SignedImg
                    src={item.path}
                    alt=""
                    className="aspect-square w-full rounded-md object-cover bg-surface-100 dark:bg-surface-700"
                  />
                </button>
                {canInsert && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={selected.has(item.path)}
                    aria-label={`Select ${item.name}`}
                    onClick={() => toggle(item.path)}
                    className={`absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold shadow-sm after:content-[''] after:absolute after:-inset-2.5 ${
                      // ponytail: the visual box stays 24px but the hit area
                      // expands to 44px (24 + 2x10). The expansion reaches
                      // into the grid gap and the neighboring cell's own
                      // expanded zone wins there; selection priority over the
                      // thumbnail's "open fullscreen" is intended (later DOM
                      // sibling paints on top).
                      selected.has(item.path)
                        ? 'border-primary-600 bg-primary-600 text-white'
                        : 'border-surface-300 bg-white/80 text-transparent dark:border-surface-600 dark:bg-surface-800/80'
                    }`}
                  >
                    ✓
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {canInsert && !loading && !error && items.length > 0 && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={insertSelected}
              disabled={visibleSelected.length === 0}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
            >
              {visibleSelected.length > 0 ? `Insert (${visibleSelected.length})` : 'Insert'}
            </button>
          </div>
        )}
      </BottomSheet>

      {viewing && (
        <ImageViewerModal src={viewing.src} alt={viewing.alt} onClose={() => setViewing(null)} />
      )}
    </>
  )
}
