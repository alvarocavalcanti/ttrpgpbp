import { useEdgeSwipe } from './hooks/useEdgeSwipe'
import { useEscapeToClose } from './hooks/useEscapeToClose'
import { useFocusTrap } from './hooks/useFocusTrap'
import { useTheme } from './hooks/useTheme'
import { BrowserRouter, Routes, Route, Link, useLocation, useSearchParams, matchPath } from 'react-router-dom'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { AuthProvider } from './features/auth/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { useAuth } from './features/auth/useAuth'
import { useDebounce } from './hooks/useDebounce'
import { ProtectedRoute } from './components/ProtectedRoute'
import { ChangelogProvider, useChangelog } from './features/changelog/useChangelog'
import { useIsServerAdmin } from './hooks/useIsServerAdmin'
import { ThemeToggle } from './components/ThemeToggle'
import { TextSizeSheet } from './components/TextSizeSheet'
import { ConnectionAnnouncer, ConnectionStatus } from './components/ConnectionStatus'
import { PermissionBanner } from './features/notifications/PermissionBanner'
import { CURRENT_TERMS_VERSION } from './features/auth/terms'
import { PwaUpdateBanner } from './components/PwaUpdateBanner'
import { PwaInstallBanner } from './components/PwaInstallBanner'
import { ScrollToTop } from './components/ScrollToTop'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Seo } from './components/Seo'
import { trackEvent, trackPageView } from './lib/analytics'
import { hasAnalyticsConsent } from './lib/analyticsConsent'
import { AnalyticsConsentBanner } from './components/AnalyticsConsentBanner'
import { isMarketingPath, normalizePath, ROUTES } from './lib/publicRoutes'
// Prerendered public routes are eager: React can only hydrate browser-prerendered
// markup when the matched tree has no Suspense boundary (createRoot emits no
// Suspense markers). `/login` is not prerendered (it serves the empty app shell),
// so it stays lazy with its own boundary.
import { PrivacyPage } from './features/auth/PrivacyPage'
import { TermsPage } from './features/auth/TermsPage'
import { FeaturesPage } from './features/marketing/FeaturesPage'
import { PressPage } from './features/marketing/PressPage'
// Prerendered public content (issue #644) is eager, like the pages above.
import { ContentPage } from './features/content/ContentPage'
import { HelpPage } from './features/help/HelpPage'
// Public tool and game-system pages (issue #645) — also prerendered, so eager.
import { DiceRollerPage } from './features/tools/DiceRollerPage'
import { GameSystemPage } from './features/game-systems/GameSystemPage'
// Anonymous public directory (#674) — prerendered and indexable.
import { DirectoryPage } from './features/directory/DirectoryPage'

const LoginPage = lazy(() => import('./features/auth/LoginPage').then(m => ({ default: m.LoginPage })))
const ProfileSettings = lazy(() => import('./features/auth/ProfileSettings').then(m => ({ default: m.ProfileSettings })))
const NotificationSettings = lazy(() => import('./features/notifications/NotificationSettings').then(m => ({ default: m.NotificationSettings })))
const AboutPage = lazy(() => import('./features/auth/AboutPage').then(m => ({ default: m.AboutPage })))
const Lobby = lazy(() => import('./features/channels/Lobby').then(m => ({ default: m.Lobby })))
const JoinChannel = lazy(() => import('./features/channels/JoinChannel').then(m => ({ default: m.JoinChannel })))
const GameDetailPage = lazy(() => import('./features/directory/GameDetailPage').then(m => ({ default: m.GameDetailPage })))
const ChannelView = lazy(() => import('./features/channels/ChannelView').then(m => ({ default: m.ChannelView })))
const ArchivedChannels = lazy(() => import('./features/channels/ArchivedChannels').then(m => ({ default: m.ArchivedChannels })))
const AdminView = lazy(() => import('./features/admin/AdminView').then(m => ({ default: m.AdminView })))
const AdminChannelView = lazy(() => import('./features/admin/AdminChannelView').then(m => ({ default: m.AdminChannelView })))
const ChangelogPage = lazy(() => import('./features/changelog/ChangelogPage').then(m => ({ default: m.ChangelogPage })))
import { useAdminUnread } from './features/admin-messages/useAdminUnread'
import { useAppBadgeSync } from './hooks/useAppBadgeSync'

const AdminMessagesView = lazy(() => import('./features/admin-messages/AdminMessagesView').then(m => ({ default: m.AdminMessagesView })))

// Per-lazy-route fallback. The public routes funnel through no Suspense at all.
const ROUTE_FALLBACK = (
  <div className="flex-1 flex items-center justify-center">
    <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin"></div>
  </div>
)

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={ROUTE_FALLBACK}>{children}</Suspense>
}

export function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-surface-50 dark:bg-surface-900 px-4">
      <Seo
        path="/404"
        title="Page not found — Role by Post"
        description="The page you're looking for does not exist."
        noindex
      />
      <h1 className="text-xl font-medium text-surface-900 dark:text-surface-100 mb-2">Page not found</h1>
      <p className="text-surface-500 dark:text-surface-400 mb-6">The page you&apos;re looking for does not exist.</p>
      <Link to="/" replace className="text-primary-600 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-200 font-medium">Return to Lobby</Link>
    </div>
  )
}

// Shared styling for the nav drawer menu rows; variants compose the prefix
// (e.g. `md:hidden`) or differ in color/layout and stay inline.
const NAV_MENU_ROW =
  'w-full text-left px-4 py-2.5 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors'
const NAV_MENU_ITEM = `block ${NAV_MENU_ROW}`

// Grouped rows, same shape as the channel sidebar: an uppercase micro-label and
// a divided block.
const MENU_GROUP_LABEL =
  'px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-surface-400 dark:text-surface-400'
const MENU_GROUP =
  'divide-y divide-surface-100 dark:divide-surface-700 border-t border-surface-100 dark:border-surface-700'

function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p className={MENU_GROUP_LABEL}>{label}</p>
      <div className={MENU_GROUP}>{children}</div>
    </>
  )
}

// Fires a GA page_view on every SPA route change (initial load is covered by
// initAnalytics). Only the pathname is reported; search terms (e.g. lobby
// search) are excluded for privacy.
function RouteTracker() {
  const location = useLocation()
  const { pathname } = location
  const { user } = useAuth()
  // Boolean, not the user object: a token refresh swaps the object and would
  // re-fire the page view for a path that never changed.
  const signedIn = Boolean(user)

  useEffect(() => {
    if (hasAnalyticsConsent()) trackPageView(pathname, signedIn)
  }, [pathname, signedIn])

  return null
}

// Per-navigation error boundary: a crash inside a lazy route (e.g. ChannelView)
// shows the fallback but leaves the nav bar and rest of the app intact. Main and
// its rooms share one key per channel, so switching rooms never remounts the
// channel subtree (#765); resetKey still clears a caught crash on any URL change.
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const path = normalizePath(pathname)
  const channelMatch = matchPath(ROUTES.channelRoom, path) ?? matchPath(ROUTES.channel, path)
  const boundaryKey = channelMatch ? `/channel/${channelMatch.params.id}` : pathname
  return <ErrorBoundary key={boundaryKey} resetKey={pathname}>{children}</ErrorBoundary>
}

// Is this ?q value a write of ours whose navigation has not rendered yet? A
// lagging write leaves the location entry untouched, so it still carries the
// key seen when the write was issued. Back/forward always lands on a different
// entry, even one whose ?q equals the value the write replaced — treating that
// as lag would block every later external change behind a write the router
// skipped.
export function isUnrenderedOwnWrite(
  qParam: string,
  pending: { value: string; from: string; key: string } | null,
  locationKey: string,
): boolean {
  return pending !== null && pending.key === locationKey && qParam === pending.from
}

function AppNav() {
  const { user, signOut } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const { isServerAdmin } = useIsServerAdmin()
  const adminUnreadCount = useAdminUnread()
  // Launcher badge owner for every route (AppNav's hooks run before its
  // channel-route early return, so /channel/* is covered too). Keeps the
  // icon badge in sync on start, foreground, focus, and background pushes —
  // iOS never clears it by itself (#517).
  useAppBadgeSync()
  const { openChangelog } = useChangelog()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [menuOpen, setMenuOpen] = useState(false)
  const [textSizeOpen, setTextSizeOpen] = useState(false)
  // Track how the menu is opened/closed (issue #511): usage counts decide
  // later which dismissal methods are worth keeping.
  const openMenu = (method: string) => {
    if (menuOpen) return
    setMenuOpen(true)
    trackEvent('menu_open', { menu: 'main', method })
  }
  const closeMenu = (method: string) => {
    if (!menuOpen) return
    setMenuOpen(false)
    trackEvent('menu_close', { menu: 'main', method })
  }
  // Right-edge swipe opens the menu drawer (touch devices); same gesture as
  // the channel sidebar so both menus behave identically. Suppressed while the
  // Text size sheet is open — a slider drag that starts near the right edge
  // would otherwise open the drawer behind it.
  useEdgeSwipe({
    open: menuOpen,
    onOpen: () => {
      if (textSizeOpen) return
      openMenu('swipe')
    },
    onClose: () => closeMenu('swipe'),
  })
  // Dedicated close X (issue #511); also closes via backdrop tap, edge
  // swipe, the hamburger toggle, or Escape — every method is tracked.
  useEscapeToClose(() => closeMenu('escape'))
  // Focus containment while the drawer is open (UX-4).
  const menuRef = useRef<HTMLElement>(null)
  useFocusTrap(menuRef, menuOpen)
  // Local input state so URL search params only update once the query settles
  // (M10), instead of on every keystroke.
  const qParam = searchParams.get('q') ?? ''
  const [searchInput, setSearchInput] = useState(qParam)
  const debouncedSearch = useDebounce(searchInput, 300)
  // The value ?q was last known to hold — our own write or an adopted
  // navigation. The URL is the source of truth; this ref tells our own writes
  // apart from an external change (back/forward, a deep link).
  const knownQRef = useRef(qParam)
  // The value our last write asked the URL to hold, and the value it replaced.
  // A router navigation commits asynchronously, so for a render or two the URL
  // still reports the previous value after we already moved `knownQRef` on.
  // Tracking the pair tells that lag apart from a real external change.
  const pendingQRef = useRef<{ value: string; from: string; key: string } | null>(null)

  // One effect, so an external ?q always wins over a write. Adoption comes
  // first and returns: rewriting the box restarts the debounce, dropping the
  // write still pending for the abandoned text, and nothing is written on that
  // pass. Only the settled input is ever written, so a `debouncedSearch` that
  // lags `searchInput` can never delete or overwrite ?q.
  //
  // Only the lobby owns `q`. Never blanket-replace the query string: deep links
  // carry their own params (invite `?code=`, magic-link `?redirect=`) that this
  // effect used to wipe before their screens read them. Even on the lobby, edit
  // only `q` so unrelated params survive.
  useEffect(() => {
    // The URL caught up with our own write: the request is settled.
    if (pendingQRef.current !== null && qParam === pendingQRef.current.value) pendingQRef.current = null
    if (qParam !== knownQRef.current) {
      // The URL still holding the value our write replaced, with no Back or
      // forward behind it, is that write not having rendered yet — not an
      // external change. Acting on it readopted the abandoned text: a player
      // who cleared the box (or typed past it) while the write was in flight
      // saw the old query come back and the URL keep it.
      if (isUnrenderedOwnWrite(qParam, pendingQRef.current, location.key)) return
      pendingQRef.current = null
      knownQRef.current = qParam
      setSearchInput(qParam)
      return
    }
    if (location.pathname !== ROUTES.home) return
    if (debouncedSearch !== searchInput) return
    // The URL already holds the settled text: nothing to write. Skipping it
    // matters because a write mints a new location key, which re-runs this
    // effect — writing the same ?q would loop.
    if (qParam === debouncedSearch) return
    knownQRef.current = debouncedSearch
    pendingQRef.current = { value: debouncedSearch, from: qParam, key: location.key }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      if (debouncedSearch) next.set('q', debouncedSearch)
      else next.delete('q')
      return next
    }, { replace: true })
  }, [qParam, debouncedSearch, searchInput, location.pathname, location.key, setSearchParams])

  // The Discover tab has its own search box (#674), and the header's My Games
  // search cannot affect it — a second, inert search box on that screen would
  // only confuse. Hidden there, unchanged everywhere else.
  const showLobbySearch = location.pathname === '/' && searchParams.get('tab') !== 'discover'

  if (!user || location.pathname.startsWith('/channel/')) return null

  return (
    <header className="bg-white dark:bg-surface-800 shadow-sm p-4 flex justify-between items-center gap-2 relative z-50">
      <Link to="/" replace className="flex items-center gap-2 text-lg font-bold text-surface-900 dark:text-surface-100 hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate min-w-0">
        <img src="/RoleByPost.png" alt="" className="w-8 h-8 rounded" />
        Role by Post
      </Link>
      
      <div className="flex items-center flex-shrink-0 gap-2 min-h-11">
        <ConnectionStatus />
        {showLobbySearch && (
          <form className="relative hidden md:block" onSubmit={(e) => e.preventDefault()}>
            <svg className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400 dark:text-surface-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 18a7 7 0 110-14 7 7 0 010 14z" />
            </svg>
            <input 
              type="text"
              name="q"
              aria-label="Search channels"
              placeholder="Search..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="bg-white dark:bg-surface-800 w-10 focus:w-64 xl:w-48 pl-9 pr-3 py-1.5 text-sm border border-surface-300 dark:border-surface-600 rounded-md focus:outline-none focus:ring-1 focus:ring-primary-500 transition-[width] duration-150 placeholder:opacity-0 focus:placeholder:opacity-100 xl:placeholder:opacity-100"
            />
          </form>
        )}
        <span className="hidden md:inline-flex"><ThemeToggle /></span>
        <button
          type="button"
          onClick={() => (menuOpen ? closeMenu('toggle') : openMenu('toggle'))}
          className="relative p-2 -mr-2 text-surface-600 dark:text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
          aria-label={adminUnreadCount > 0 ? 'Menu, unread messages' : 'Menu'}
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {adminUnreadCount > 0 && (
            <span className="absolute top-2 right-2 block h-2 w-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-surface-800" />
          )}
        </button>

        {menuOpen && (
          <>
            {/* Backdrop: tap anywhere outside the drawer to close (replaces the
                old outside-mousedown handler used by the popup menu). */}
            <div
              data-testid="menu-backdrop"
              className="fixed inset-0 bg-surface-600 bg-opacity-75 dark:bg-surface-900 dark:bg-opacity-80 z-40"
              onClick={() => closeMenu('backdrop')}
              aria-hidden="true"
            />
            {/* Right drawer, same layout as the channel sidebar. Rendered
                conditionally, so only the open transition animates. */}
            <nav
              ref={menuRef}
              aria-label="Main menu"
              className="fixed inset-y-0 right-0 z-50 w-80 max-w-[calc(100vw-1rem)] bg-white dark:bg-surface-800 overflow-y-auto border-l border-surface-200 dark:border-surface-700 shadow-lg motion-safe:animate-slide-in-right"
            >

            {/* Close X (issue #511): same size/position as the header
                hamburger, not its own row (per the #382 vertical-space rule). */}
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => closeMenu('button')}
              data-testid="menu-close"
              className="absolute top-2 right-2 p-2 text-surface-500 dark:text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Folded-in header controls on compact screens (issue #382): search.
                Lobby-only, matching the header search; the wrapper hides the
                whole row on desktop so it leaves no empty border behind. */}
            {showLobbySearch && (
              <div className="md:hidden border-t border-surface-100 dark:border-surface-700 px-4 py-2">
                <form onSubmit={(e) => e.preventDefault()}>
                  <input
                    type="text"
                    aria-label="Search channels in menu"
                    placeholder="Search channels..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="w-full bg-white dark:bg-surface-800 border border-surface-300 dark:border-surface-600 rounded-md shadow-sm px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </form>
              </div>
            )}
            <MenuGroup label="You">
              <Link
                to={ROUTES.settings}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Account
              </Link>
              <Link
                to={ROUTES.notifications}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Notifications
              </Link>
              <button
                type="button"
                onClick={() => {
                  closeMenu('action')
                  setTextSizeOpen(true)
                }}
                className={NAV_MENU_ITEM}
              >
                Text size
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className={`md:hidden ${NAV_MENU_ITEM}`}
              >
                {isDark ? 'Light mode' : 'Dark mode'}
              </button>
            </MenuGroup>
            <MenuGroup label="Messages">
              <Link
                to={ROUTES.messages}
                className={`flex justify-between items-center ${NAV_MENU_ROW}`}
                onClick={() => closeMenu('action')}
              >
                <span>Messages</span>
                {adminUnreadCount > 0 && (
                  <span role="img" aria-label="Unread messages" className="h-2 w-2 rounded-full bg-red-500" />
                )}
              </Link>
              {/* Report a Bug is a Messages deep link (#796), so it lives with
                  its destination instead of next to Help. */}
              <Link
                to={`${ROUTES.messages}?compose=bug`}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Report a Bug
              </Link>
            </MenuGroup>
            <MenuGroup label="Browse">
              <Link
                to={ROUTES.archived}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Archived Channels
              </Link>
              <Link
                to={ROUTES.help}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Help
              </Link>
              <Link
                to={ROUTES.features}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Features
              </Link>
              <Link
                to={ROUTES.about}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                About
              </Link>
              <button
                type="button"
                onClick={() => {
                  closeMenu('action')
                  openChangelog()
                }}
                className={NAV_MENU_ITEM}
              >
                Change Log
              </button>
            </MenuGroup>
            <MenuGroup label="Legal">
              <Link
                to={ROUTES.aiDisclaimer}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                AI Disclaimer
              </Link>
              <Link
                to={ROUTES.privacy}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Privacy Policy
              </Link>
              <Link
                to={ROUTES.terms}
                className={NAV_MENU_ITEM}
                onClick={() => closeMenu('action')}
              >
                Terms of Service
              </Link>
            </MenuGroup>
            {isServerAdmin && (
              <MenuGroup label="Server Admin">
                <Link
                  to={ROUTES.admin}
                  className={NAV_MENU_ITEM}
                  onClick={() => closeMenu('action')}
                >
                  Server Admin
                </Link>
              </MenuGroup>
            )}
            <div className="border-t border-surface-100 dark:border-surface-700 my-1"></div>
            <button
              type="button"
              onClick={() => {
                closeMenu('action')
                signOut()
              }}
              className="block w-full text-left px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-surface-100 dark:hover:bg-surface-700"
            >
              Sign Out
            </button>
            </nav>
          </>
        )}
      </div>
      {/* Outside the drawer <nav>: its slide-in transform would become the
          containing block for the sheet's fixed backdrop. */}
      {textSizeOpen && <TextSizeSheet onClose={() => setTextSizeOpen(false)} />}
    </header>
  )
}

// The public marketing pages are often the first thing a signed-out visitor
// sees; the install prompt pitching one-tap access before they have an account
// reads as noise, so it stays hidden there (#526). `/` is only marketing when
// signed out — for a signed-in user it is the lobby, which keeps the prompt.
function InstallBannerGate() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  if (isMarketingPath(pathname) || (pathname === ROUTES.home && !user)) return null
  return <PwaInstallBanner />
}

// The push-notification permission prompt lived in the Lobby's flow, pushing
// the channel list down. All transient banners now float in one host (#620),
// so it renders there too — gated to the Lobby to preserve where it appears,
// and to the same readiness ProtectedRoute enforces before rendering <Outlet/>
// (#635 review): the prompt (and its hook's subscription reconcile) must not
// run before the profile loads or while a terms re-acceptance is pending.
function PermissionBannerGate() {
  const { pathname } = useLocation()
  const { user, profile, loading } = useAuth()
  if (pathname !== '/') return null
  if (loading || !user || !profile || profile.terms_version !== CURRENT_TERMS_VERSION) return null
  return <PermissionBanner />
}

// The app shell. On the Messages inbox, the admin console, and the public help
// pages the shell pins to the viewport height and lets <main> own the remaining
// space (with min-h-0 so the flex children may shrink), which lets those screens
// scroll internally — fixed nav, fixed header — exactly like a channel. Every
// other route keeps the document-scroll layout.
function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  // Routes whose screen owns its own scrolling. Normalize a trailing slash first
  // so `/help/` matches too. ROUTES.adminChannel and ROUTES.helpTopic are param
  // templates, so match those; ROUTES.admin and ROUTES.help are exact paths.
  const path = normalizePath(pathname)
  const fillViewport =
    path === ROUTES.messages ||
    path === ROUTES.admin ||
    matchPath(ROUTES.adminChannel, path) !== null ||
    path === ROUTES.help ||
    matchPath(ROUTES.helpTopic, path) !== null

  return (
    <div className={`${fillViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'} bg-surface-50 dark:bg-surface-900 flex flex-col`}>
      {/* One announcement owner for the whole app: the header chips are
          swapped on every lobby <-> channel navigation, so a live region
          inside one would repeat on each mount. */}
      <ConnectionAnnouncer />
      <AppNav />
      {/* Single floating banner host (issue #620): transient, actionable
          banners live here so none of them changes the document height or
          pushes the layout down. Connection state moved to the header chip
          (issue #882) — it is a persistent condition, not an interruption.
          The container is pointer-transparent so only the cards intercept
          taps. z-[60] sits above the z-50 modals, like before. */}
      <div data-testid="app-banner-host" className="fixed top-3 inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none">
        <PwaUpdateBanner />
        <InstallBannerGate />
        <PermissionBannerGate />
      </div>
      <main className={`flex-1 flex flex-col ${fillViewport ? 'min-h-0' : ''}`}>
        <RouteErrorBoundary>{children}</RouteErrorBoundary>
      </main>
    </div>
  )
}

export default function App() {
  // The inline script in index.html hides #root for visitors with a persisted
  // session so the prerendered marketing landing never paints before the lobby
  // (issue #658). Reveal it once React has committed its first tree.
  useEffect(() => {
    document.documentElement.removeAttribute('data-auth-pending')
  }, [])

  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <ScrollToTop />
          <RouteTracker />
          <AnalyticsConsentBanner />
          <ChangelogProvider>
            <AppShell>
              <Routes>
                <Route path={ROUTES.login} element={<Lazy><LoginPage /></Lazy>} />

                <Route element={<ProtectedRoute />}>
                  <Route path={ROUTES.home} element={<Lazy><Lobby /></Lazy>} />
                  <Route path={ROUTES.archived} element={<Lazy><ArchivedChannels /></Lazy>} />
                  <Route path={ROUTES.messages} element={<Lazy><AdminMessagesView /></Lazy>} />
                  <Route path={ROUTES.admin} element={<Lazy><AdminView /></Lazy>} />
                  <Route path={ROUTES.adminChannel} element={<Lazy><AdminChannelView /></Lazy>} />
                  <Route path={ROUTES.join} element={<Lazy><JoinChannel /></Lazy>} />
                  <Route path={ROUTES.channel} element={<Lazy><ChannelView /></Lazy>} />
                  <Route path={ROUTES.channelRoom} element={<Lazy><ChannelView /></Lazy>} />
                  <Route path={ROUTES.settings} element={<Lazy><ProfileSettings /></Lazy>} />
                  <Route path={ROUTES.notifications} element={<Lazy><NotificationSettings /></Lazy>} />
                  <Route path={ROUTES.changelog} element={<Lazy><ChangelogPage /></Lazy>} />
                  <Route path={ROUTES.about} element={<Lazy><AboutPage /></Lazy>} />
                </Route>
                <Route path={ROUTES.privacy} element={<PrivacyPage />} />
                <Route path={ROUTES.terms} element={<TermsPage />} />
                <Route path={ROUTES.features} element={<FeaturesPage />} />
                <Route path={ROUTES.press} element={<PressPage />} />
                <Route path={ROUTES.diceRoller} element={<DiceRollerPage />} />
                <Route path={ROUTES.gameSystem} element={<GameSystemPage />} />
                <Route path={ROUTES.playByPost} element={<ContentPage />} />
                <Route path={ROUTES.directory} element={<DirectoryPage />} />
                {/* Shareable public game page (#755): outside ProtectedRoute so a
                    signed-out visitor from an external link sees the listing. */}
                <Route path={ROUTES.game} element={<Lazy><GameDetailPage /></Lazy>} />
                <Route path={ROUTES.howToDnd} element={<ContentPage />} />
                <Route path={ROUTES.howToRun} element={<ContentPage />} />
                <Route path={ROUTES.vsDiscord} element={<ContentPage />} />
                <Route path={ROUTES.alternatives} element={<ContentPage />} />
                <Route path={ROUTES.altRpol} element={<ContentPage />} />
                <Route path={ROUTES.altMythWeavers} element={<ContentPage />} />
                <Route path={ROUTES.aiDisclaimer} element={<ContentPage />} />
                <Route path={ROUTES.help} element={<HelpPage />} />
                <Route path={ROUTES.helpTopic} element={<HelpPage />} />
                <Route path={ROUTES.notFound} element={<NotFound />} />
              </Routes>
            </AppShell>
          </ChangelogProvider>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
