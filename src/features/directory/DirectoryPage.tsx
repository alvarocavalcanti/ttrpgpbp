import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LinkifiedText } from '../../components/LinkifiedText'
import { PlatformStats } from '../../components/PlatformStats'
import { Seo } from '../../components/Seo'
import { isPrerender } from '../../lib/automation'
import { ROUTES } from '../../lib/publicRoutes'
import { trackEvent } from '../../lib/analytics'
import { useDebounce } from '../../hooks/useDebounce'
import { useAuth } from '../auth/useAuth'
import { usePlatformStats } from '../../hooks/usePlatformStats'
import { gameSystemLabel } from '../channels/lobbyFormat'
import { MarketingHeader } from '../marketing/MarketingHeader'
import { SiteFooter } from '../marketing/SiteFooter'
import { usePublicChannelsAnon } from './usePublicChannelsAnon'

// Public, indexable directory of listed channels (#674 Phase 1.5).
//
// Anonymous visitors and crawlers see GM-authored name + description only, and
// every action routes to sign-in. The page is a prerendered shell plus a
// client-fetched list: at build time only the intro copy is captured, so a
// failed or slow fetch can never bake an error or a stale page into the static
// HTML, and a failed fetch at runtime degrades to the intro rather than a blank
// page.
export function DirectoryPage() {
  const { user } = useAuth()
  const prerender = isPrerender()
  // #856: search is applied by the database over every listed game, so a match
  // is found even when it sits on a page the visitor has not loaded. Typing is
  // local until it settles, so the RPC fires per pause, not per key.
  const [searchInput, setSearchInput] = useState('')
  const search = useDebounce(searchInput, 300)
  const { channels, loading, loadingMore, error, loadMoreError, hasMore, refetch, loadMore } =
    usePublicChannelsAnon({ enabled: !prerender, search })
  // #808: platform totals sit between the intro and the listings. Its own hook
  // and its own state — a failed stats fetch must never touch the list.
  const { stats: platformStats, loading: statsLoading } = usePlatformStats({ enabled: !prerender })

  const handleSignInClick = () => {
    trackEvent('directory_signin_click')
  }

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-900 flex flex-col">
      <Seo path={ROUTES.directory} />
      {!user && <MarketingHeader />}

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pb-16">
        <h1 className="pt-8 text-3xl sm:text-4xl font-extrabold tracking-tight text-surface-900 dark:text-surface-100">
          Games looking for players
        </h1>
        <p className="mt-3 text-surface-600 dark:text-surface-400">
          Tabletop RPG campaigns recruiting players right now. Each listing is written by its Game
          Master — what the game is about and what they expect from the table. Sign in to apply;
          the GM reviews every application before you join.
        </p>
        <p className="mt-2 text-sm text-surface-500 dark:text-surface-400">
          Messages and player details always stay inside the campaign.
        </p>

        {user && (
          <p className="mt-4">
            <Link
              to={ROUTES.home}
              className="inline-flex items-center min-h-11 text-sm font-semibold text-primary-700 dark:text-primary-300 hover:underline"
            >
              Open the app
            </Link>
          </p>
        )}

        <div className="mt-6">
          {/* Rendered in the prerender pass too, with placeholders: the shell
              reserves the band's height so the listings do not move when the
              numbers arrive, and no count is ever baked into the static HTML. */}
          <PlatformStats
            stats={platformStats}
            loading={prerender || statsLoading}
            variant="public"
          />
        </div>

        <section aria-label="Listed games" className="mt-6">
          {/* #856: the search box sits outside the loading/error branches on
              purpose — a query change flips the list into its loading state, and
              an input inside those branches would unmount mid-typing, losing
              focus and swallowing the next keystroke. */}
          <div className="mb-4">
            <label
              htmlFor="directorySearch"
              className="block text-sm font-medium text-surface-700 dark:text-surface-300"
            >
              Search games
            </label>
            <div className="relative mt-1">
              <svg
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400 dark:text-surface-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 18a7 7 0 110-14 7 7 0 010 14z" />
              </svg>
              <input
                id="directorySearch"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Name, description, or game system"
                className="min-h-11 bg-white dark:bg-surface-800 block w-full pl-9 pr-3 py-2 border-surface-300 dark:border-surface-600 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm border"
              />
            </div>
          </div>

          {/* The prerender pass contributes the intro above plus this loading
              shell — exactly what the client's first paint shows, so hydration
              matches — but never a list, an empty state, or an error that could
              go stale between deploys. A refined search sets `loading` while
              the previous rows stay, so the spinner is only for a list with
              nothing to show yet and the page never collapses between queries. */}
          {prerender || (loading && channels.length === 0) ? (
            <div className="flex justify-center items-center h-40" role="status" aria-label="Loading games">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 dark:border-primary-500"></div>
            </div>
          ) : error ? (
            // The intro above stays; only the list is replaced.
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-3 dark:border-red-800 dark:bg-red-950 dark:text-red-400"
            >
              <span>Couldn't load the games.</span>
              <button
                type="button"
                onClick={refetch}
                className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold hover:underline"
              >
                Retry
              </button>
            </div>
          ) : channels.length === 0 ? (
            <div className="rounded-md border border-surface-200 bg-white p-6 text-center text-sm text-surface-500 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-400">
              {search ? 'No matching games found.' : 'No games listed yet.'}
            </div>
          ) : (
            <>
              <ul className="space-y-3" aria-busy={loading}>
                {channels.map((channel, index) => (
                  // The projection carries no id by design, and the cards hold
                  // no local state, so the index is a safe key here even though
                  // a new search replaces the whole list.
                  <li key={index}>
                    {/* The description sits outside the sign-in anchor: a
                        GM-authored link inside it would nest anchors. */}
                    <div className="rounded-md border border-surface-200 bg-white p-4 shadow-sm transition-colors hover:border-primary-300 hover:bg-surface-50 dark:border-surface-700 dark:bg-surface-800 dark:hover:border-primary-700 dark:hover:bg-surface-700">
                      <h2 className="text-base font-semibold text-surface-900 dark:text-surface-100">
                        <Link
                          to={ROUTES.login}
                          onClick={handleSignInClick}
                          className="hover:underline focus-visible:ring-2 focus-visible:ring-primary-500"
                        >
                          {channel.name}
                        </Link>
                      </h2>
                      <p className="mt-0.5 text-xs text-surface-400 dark:text-surface-400">
                        {gameSystemLabel(channel.game_system)}
                      </p>
                      {channel.description && (
                        <p className="mt-1 line-clamp-3 text-sm text-surface-600 dark:text-surface-400">
                          <LinkifiedText text={channel.description} />
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {hasMore && !loading && (
                <div className="mt-4 space-y-2">
                  {loadMoreError && (
                    <p role="alert" className="text-center text-sm text-red-700 dark:text-red-400">
                      Couldn't load more games.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={loadingMore}
                    className="w-full inline-flex justify-center rounded-md border border-surface-300 bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700"
                  >
                    {loadingMore ? 'Loading...' : loadMoreError ? 'Try again' : 'Load more'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
