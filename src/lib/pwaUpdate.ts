import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { hardReload } from './hardReload'

export type PwaUpdateStatus = 'idle' | 'offline-ready' | 'update-available' | 'updating'

// Build id injected at build time (vite.config.ts `define`, issue #601).
export const APP_BUILD = __APP_BUILD__

const KEY_BUILD = 'pwa-build'
const KEY_PENDING = 'pwa-update-pending'
const SESSION_HEAL = 'pwa-heal-attempted'

// Build handshake with a waiting worker (see handleUpdateReady): the banner
// must only offer an update the page is not already running.
const MSG_GET_BUILD = 'GET_BUILD'
const MSG_SW_BUILD = 'SW_BUILD'
const BUILD_QUERY_TIMEOUT = 1000

// Chrome throttles its own service-worker update checks (~24h); a WebAPK
// resumed from background may never re-check, so the app re-checks on resume.
const UPDATE_CHECK_INTERVAL = 60_000

// Storage access wrapped once: private mode / disabled storage must degrade
// the handshake to a no-op, never throw.
function readStore(get: () => string | null): string | null {
  try {
    return get()
  } catch {
    return null
  }
}

function writeStore(set: () => void): void {
  try {
    set()
  } catch {
    // Handshake state is best-effort; the update flow still works without it.
  }
}

// Module-singleton store (same pattern as lib/realtime): the service worker is
// registered once at module load rather than per component, so React StrictMode
// double-mounting can never double-register it.
const listeners = new Set<() => void>()
let status: PwaUpdateStatus = 'idle'

function notify() {
  for (const listener of listeners) listener()
}

function setStatus(next: PwaUpdateStatus) {
  if (next === status) return
  status = next
  notify()
}

const getSnapshot = () => status
const getServerSnapshot: () => PwaUpdateStatus = () => 'idle'

// Read through a call: a direct `status === 'updating'` comparison narrows the
// module variable for the rest of an async function, hiding later transitions.
const isUpdating = () => status === 'updating'

// Boot handshake (issue #601): verifies an update reload actually landed on a
// new build. `stored` is the last confirmed build, `pending` the build an
// update reload was requested from, `current` the build now running.
// Extracted pure so tests can drive every combination without reloading.
export function runBuildHandshake(
  stored: string | null,
  pending: string | null,
  current: string,
  healAttempted: boolean,
  deps: { writeBuild: () => void; clearPending: () => void; heal: () => void },
): void {
  if (!stored) {
    deps.writeBuild()
    return
  }
  if (stored !== current) {
    // A new build is running: the update (or any deploy) landed.
    deps.writeBuild()
    deps.clearPending()
    return
  }
  // Same build as last boot, but an update reload was requested from it: the
  // reload re-served the stale shell and the banner would loop forever.
  if (pending === current && !healAttempted) deps.heal()
}

function bootHandshake() {
  const stored = readStore(() => localStorage.getItem(KEY_BUILD))
  const pending = readStore(() => localStorage.getItem(KEY_PENDING))
  const healAttempted = readStore(() => sessionStorage.getItem(SESSION_HEAL)) !== null
  runBuildHandshake(stored, pending, APP_BUILD, healAttempted, {
    writeBuild: () => writeStore(() => localStorage.setItem(KEY_BUILD, APP_BUILD)),
    clearPending: () => writeStore(() => localStorage.removeItem(KEY_PENDING)),
    heal: () => void selfHeal(),
  })
}

// The update didn't take, or the worker stalled: drop everything the old
// version cached and reload with a cache-busting URL so a pinned container
// can't re-serve the stale shell. The destructive cleanup runs once per app
// session — if the WebAPK container itself is pinned, re-nuking would just
// loop — but the reload always runs, so a later update attempt after the
// timeout can never leave the banner stuck on "Updating…" (issue #601).
export async function selfHeal(): Promise<void> {
  // Offline the cached shell is the only thing that opens the app: never
  // delete it, reload plainly, and retry the update on the next online boot.
  if (navigator.onLine === false) {
    hardReload()
    return
  }
  if (readStore(() => sessionStorage.getItem(SESSION_HEAL)) === null) {
    writeStore(() => sessionStorage.setItem(SESSION_HEAL, '1'))
    try {
      const registrations = await navigator.serviceWorker.getRegistrations()
      // Terminating a registration also terminates the push subscription that
      // is bound to it. Unsubscribe first so the browser state is
      // deterministic: the next boot sees no subscription and the push hook
      // recreates one (see ensurePushSubscription), instead of the device
      // silently running without push until the user toggles it manually.
      await Promise.allSettled(registrations.map(async (registration) => {
        const subscription = await registration.pushManager?.getSubscription?.()
        await subscription?.unsubscribe?.()
      }))
      // allSettled: one failed unregister must not skip the cache cleanup.
      await Promise.allSettled(registrations.map((registration) => registration.unregister()))
      const names = await caches.keys()
      await Promise.all(names.map((name) => caches.delete(name)))
    } catch {
      // Even a partial nuke beats the stale shell; the busted reload below
      // still goes to the network.
    }
  }
  hardReload({ bustCache: true })
}

let swRegistration: ServiceWorkerRegistration | undefined
let lastUpdateCheck = 0

function checkForUpdate() {
  if (!swRegistration) return
  const now = Date.now()
  if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return
  lastUpdateCheck = now
  swRegistration.update().catch(() => {
    // Transient failure: reset the throttle so the `online` event retries
    // immediately instead of waiting out the minute.
    lastUpdateCheck = 0
  })
}

// Asks a waiting worker which build it was compiled from. Resolves `null` when
// it cannot answer — a worker deployed before this handshake existed, a broken
// channel — so the caller falls back to the banner rather than hiding a real
// update.
export function askWorkerBuild(
  worker: ServiceWorker,
  timeoutMs = BUILD_QUERY_TIMEOUT,
): Promise<string | null> {
  return new Promise((resolve) => {
    let channel: MessageChannel | undefined
    let timer: number | undefined
    let settled = false
    const settle = (build: string | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      channel?.port1.close()
      channel?.port2.close()
      resolve(build)
    }
    try {
      channel = new MessageChannel()
      channel.port1.onmessage = (event: MessageEvent) => {
        const data = event.data as { type?: string; build?: unknown } | undefined
        if (data?.type !== MSG_SW_BUILD) return
        settle(typeof data.build === 'string' && data.build !== '' ? data.build : null)
      }
      timer = window.setTimeout(() => settle(null), timeoutMs)
      worker.postMessage({ type: MSG_GET_BUILD }, [channel.port2])
    } catch {
      settle(null)
    }
  })
}

let updateQueryInFlight = false
// Counts waiting-worker notifications: one that lands during a query is folded
// into that run, which re-reads the waiting slot before settling.
let updateQueryCount = 0
// Set by reloadToUpdate, which drives its own reload.
let reloading = false
let controllerQueryInFlight = false
// Counts controller-change callbacks: one that lands during a query is folded
// into that run, which re-reads the controller before settling.
let controllerChangeCount = 0

// A controller change means a worker just took over — ours (the silent
// same-build activation below) or another tab's. Ask that worker its build and
// reload only if this page is not already running it, so duplicate callbacks
// for one takeover cannot bounce an up-to-date page and a genuinely stale tab
// still reloads no matter how long the takeover took. A takeover that lands
// while the query is in flight is folded into the same run: after the reply,
// any callback that arrived re-runs the check on the new controller.
async function handleControllerChange() {
  controllerChangeCount++
  if (reloading || controllerQueryInFlight) return
  controllerQueryInFlight = true
  try {
    for (;;) {
      const seen = controllerChangeCount
      const controller = navigator.serviceWorker.controller
      const build = controller ? await askWorkerBuild(controller) : null
      // A tap may have started while the query was in flight; reloadToUpdate
      // owns the reload then.
      if (reloading) return
      // Another takeover arrived: this reply belongs to a worker that no longer
      // controls the page, so ignore it and re-check the current one.
      if (controllerChangeCount !== seen) continue
      if (build !== APP_BUILD) hardReload()
      return
    }
  } finally {
    controllerQueryInFlight = false
  }
}

// workbox-window prompts whenever a worker is waiting, but a worker installed
// from the build the page already runs is not an update: navigation is
// network-first (src/sw.ts), so a fresh open serves the new shell long before
// the old worker is replaced, and the banner would ask the user to reload onto
// the code they are looking at. Only a different build is worth
// prompting for; the equal-build worker is let through silently so the
// precache stays aligned with the running page.
async function handleUpdateReady() {
  updateQueryCount++
  if (isUpdating() || updateQueryInFlight) return
  updateQueryInFlight = true
  try {
    for (;;) {
      const seen = updateQueryCount
      const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
      // reloadToUpdate may have run while the query was in flight: never
      // downgrade "Updating…" back to the prompt.
      if (isUpdating()) return
      const waiting = registration?.waiting
      const build = waiting ? await askWorkerBuild(waiting) : null
      if (isUpdating()) return
      // A newer worker was installed during the query: the reply above is about
      // a worker that already left the waiting slot, so evaluate the current
      // one instead of dropping its prompt.
      if (updateQueryCount !== seen) continue
      if (waiting && build === APP_BUILD) {
        // The page already runs this worker's build: drop any banner an older
        // worker raised, let this one take over, and keep the precache aligned.
        setStatus('idle')
        try {
          waiting.postMessage({ type: 'SKIP_WAITING' })
        } catch {
          // Worker vanished; there is nothing to update either way.
        }
        return
      }
      setStatus('update-available')
      return
    }
  } finally {
    updateQueryInFlight = false
  }
}

function register() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  bootHandshake()
  registerSW({
    immediate: true,
    onNeedRefresh: () => void handleUpdateReady(),
    onOfflineReady: () => setStatus('offline-ready'),
    // reloadToUpdate drives its own reload. A controller change it did not ask
    // for still reloads a stale page here (handleControllerChange).
    onNeedReload: () => void handleControllerChange(),
    onRegisteredSW: (_swScriptUrl, registration) => {
      swRegistration = registration ?? undefined
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
  window.addEventListener('online', checkForUpdate)
}
register()

// Tap the prompt CTA. Do NOT lean on workbox-window's `controlling` event:
// when the PWA has been backgrounded for a while, Chrome on Android may freeze
// the page long enough that the waiting worker is already claimed (so there is
// no `waiting` worker left to skip and `controllerchange` has fired while we
// were frozen) — the tap then silently no-ops and the banner stays put. Fetch a
// fresh registration, post SKIP_WAITING ourselves, and reload the moment the
// new worker reports it has taken over. Waiting for the worker's own lifecycle
// (not a fixed clock) guarantees the reload runs under the new worker: a
// timeout reload can land while the old worker still controls the page, serving
// the stale shell forever (issue #527 — "Updating…" that never updates on
// Safari). The worker's SKIP_WAITING handler (src/sw.ts) does the actual skip.
//
// The PAGE is the single reload driver. The worker used to also call
// `WindowClient.navigate()`, which raced this page-side reload and produced a
// double navigation (a slow banner reload). The worker now posts
// SW_UPDATED instead; `controllerchange` and its own `statechange` stay as
// backstops. Every signal funnels through the idempotent `finish()`, so exactly
// one reload runs.
export function reloadToUpdate() {
  if (reloading) return
  // ponytail: page-lifetime singleton guard, never reset; a fresh load
  // re-imports the module. If a reload were ever blocked forever the banner
  // would stay "Updating…" instead of silently dropping a second tap.
  reloading = true
  setStatus('updating')

  // Remember the build we're leaving: if the next boot runs this same build,
  // the boot handshake knows the update didn't take and self-heals (#601).
  writeStore(() => localStorage.setItem(KEY_PENDING, APP_BUILD))

  let finished = false
  let timer: number | undefined
  function finish() {
    if (finished) return
    finished = true
    window.clearTimeout(timer)
    hardReload()
  }

  // The new worker tells every window it claimed to reload itself; this is the
  // reliable takeover signal where `controllerchange` is dropped (Android).
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    if ((event.data as { type?: string } | undefined)?.type === 'SW_UPDATED') finish()
  })
  // Belt and braces: browsers that do fire controllerchange take this path.
  navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true })

  void navigator.serviceWorker.getRegistration().then((reg) => {
    const candidate = reg?.waiting ?? reg?.installing
    if (!candidate) return
    // Already activated while the page was frozen: nothing to wait for.
    if (candidate.state === 'activated') {
      finish()
      return
    }
    candidate.addEventListener('statechange', () => {
      // `redundant` means the install failed — never reload for it; the
      // safety net below covers a genuinely stuck worker.
      if (candidate.state === 'activated') finish()
    })
    candidate.postMessage({ type: 'SKIP_WAITING' })
  })

  // Safety net: if the worker never takes control (frozen page, pending fetch
  // requests, already-claimed worker), nuke caches and reload busted instead
  // of a plain reload, which risks re-serving the stale shell under the old
  // worker and looping the banner (issue #601). `finish` cancels this the
  // moment a takeover signal arrives, so a slow worker near the 3s mark can't
  // trigger both paths.
  timer = window.setTimeout(() => {
    if (finished) return
    finished = true
    void selfHeal()
  }, 3000)
}

export function usePwaUpdate() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot,
    getServerSnapshot,
  )
}
