import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Capture the options registerSW is called with so tests can drive the update
// callbacks the service worker fires, plus the fresh registration the CTA reads
// at tap time.
const capture = vi.hoisted(() => ({
  opts: null as {
    onNeedRefresh?: () => void
    onOfflineReady?: () => void
    onNeedReload?: () => void
    onRegisteredSW?: (swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) => void
  } | null,
  getRegistration: vi.fn(),
  getRegistrations: vi.fn(),
  unregister: vi.fn(),
  addEventListener: vi.fn(),
  controller: null as unknown,
  hardReload: vi.fn(),
  cachesKeys: vi.fn(),
  cachesDelete: vi.fn(),
}))

vi.mock('virtual:pwa-register', () => ({
  registerSW: (opts: {
    onNeedRefresh?: () => void
    onOfflineReady?: () => void
    onNeedReload?: () => void
    onRegisteredSW?: (swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) => void
  }) => {
    capture.opts = opts
    return vi.fn()
  },
}))

vi.mock('./hardReload', () => ({ hardReload: capture.hardReload }))

// In-memory MessageChannel: a reply sent on the transferred port lands on the
// page's port. Real ports deliver asynchronously, hence the microtask.
type FakePort = {
  onmessage: ((event: { data: unknown }) => void) | null
  close: () => void
  postMessage: (data: unknown) => void
}

class FakeMessageChannel {
  port1: FakePort
  port2: FakePort

  constructor() {
    const port1: FakePort = { onmessage: null, close: vi.fn(), postMessage: () => {} }
    this.port1 = port1
    this.port2 = {
      onmessage: null,
      close: vi.fn(),
      postMessage: (data: unknown) => queueMicrotask(() => port1.onmessage?.({ data })),
    }
  }
}

// A waiting worker that answers the build query with `build`; null means it
// never answers (a worker deployed before the handshake existed).
function waitingWorker(build: string | null) {
  return {
    state: 'installed',
    postMessage: vi.fn((message: unknown, transfer?: unknown[]) => {
      if (build === null) return
      if ((message as { type?: string } | undefined)?.type !== 'GET_BUILD') return
      const port = transfer?.[0] as FakePort | undefined
      port?.postMessage({ type: 'SW_BUILD', build })
    }),
    addEventListener: vi.fn(),
  }
}

// A worker whose build reply the test sends, so a query can be held open while
// another takeover happens.
function deferredWorker() {
  let port: FakePort | undefined
  const worker = {
    state: 'activated',
    postMessage: vi.fn((_message: unknown, transfer?: unknown[]) => {
      port = transfer?.[0] as FakePort | undefined
    }),
    addEventListener: vi.fn(),
  }
  return { worker, reply: (build: string) => port?.postMessage({ type: 'SW_BUILD', build }) }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

let pwaUpdate: typeof import('./pwaUpdate')

beforeEach(async () => {
  vi.resetModules()
  capture.opts = null
  capture.getRegistration.mockReset()
  capture.getRegistration.mockResolvedValue(undefined)
  capture.getRegistrations.mockReset()
  capture.getRegistrations.mockResolvedValue([])
  capture.unregister.mockReset()
  capture.unregister.mockResolvedValue(true)
  capture.addEventListener.mockReset()
  capture.controller = null
  capture.hardReload.mockReset()
  capture.cachesKeys.mockReset()
  capture.cachesKeys.mockResolvedValue([])
  capture.cachesDelete.mockReset()
  capture.cachesDelete.mockResolvedValue(true)
  Object.defineProperty(navigator, 'serviceWorker', {
    value: {
      get controller() {
        return capture.controller
      },
      getRegistration: capture.getRegistration,
      getRegistrations: capture.getRegistrations,
      addEventListener: capture.addEventListener,
    },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'caches', {
    value: { keys: capture.cachesKeys, delete: capture.cachesDelete },
    configurable: true,
  })
  // The boot handshake reads/writes storage on every module import; a stale
  // marker from an earlier test would look like a failed update.
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('MessageChannel', FakeMessageChannel)
  pwaUpdate = await import('./pwaUpdate')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('pwaUpdate store', () => {
  it('starts idle', () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    expect(result.current).toBe('idle')
  })

  it('flips to update-available when the waiting worker is a different build', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    capture.getRegistration.mockResolvedValue({ waiting: waitingWorker('build-other') })
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')
  })

  it('stays idle when the waiting worker is the build already running', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    const waiting = waitingWorker(pwaUpdate.APP_BUILD)
    capture.getRegistration.mockResolvedValue({ waiting })
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('idle')
    // The page already matches the worker, so it takes over without a prompt
    // and the precache stays aligned.
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    // Its takeover must not bounce this page: the new controller reports the
    // build the page already runs.
    capture.controller = waitingWorker(pwaUpdate.APP_BUILD)
    await act(async () => {
      capture.opts?.onNeedReload?.()
      await flush()
    })
    expect(capture.hardReload).not.toHaveBeenCalled()
  })

  it('does not reload twice for duplicate controller-change callbacks', async () => {
    capture.controller = waitingWorker(pwaUpdate.APP_BUILD)
    await act(async () => {
      capture.opts?.onNeedReload?.()
      capture.opts?.onNeedReload?.()
      await flush()
    })
    expect(capture.hardReload).not.toHaveBeenCalled()
  })

  it('clears a stale prompt when the waiting worker matches the page', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    const registration = { waiting: waitingWorker('build-other') }
    capture.getRegistration.mockResolvedValue(registration)
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')

    // The deploy healed itself: the worker now waiting is the running build.
    registration.waiting = waitingWorker(pwaUpdate.APP_BUILD)
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('idle')
  })

  it('prompts for a newer waiting worker installed during the query', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    const first = deferredWorker()
    const registration = { waiting: first.worker }
    capture.getRegistration.mockResolvedValue(registration)
    capture.opts?.onNeedRefresh?.()
    // A newer build replaces the worker while the first query is unresolved;
    // its notification is folded into the running check.
    registration.waiting = waitingWorker('build-other')
    capture.opts?.onNeedRefresh?.()
    first.reply(pwaUpdate.APP_BUILD)
    await act(async () => {
      await flush()
    })
    expect(result.current).toBe('update-available')
    // The matching worker left the waiting slot, so it must not be skipped.
    expect(first.worker.postMessage).not.toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('reloads a stale page when another tab activates a different build', async () => {
    capture.controller = waitingWorker('build-other')
    await act(async () => {
      capture.opts?.onNeedReload?.()
      await flush()
    })
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('reloads when the controlling worker cannot be identified', async () => {
    capture.controller = null
    await act(async () => {
      capture.opts?.onNeedReload?.()
      await flush()
    })
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('rechecks when a different worker takes over during the query', async () => {
    const first = deferredWorker()
    capture.controller = first.worker
    capture.opts?.onNeedReload?.()
    // A different build takes control while the first query is unresolved; its
    // callback is folded into the running check.
    capture.controller = waitingWorker('build-other')
    capture.opts?.onNeedReload?.()
    first.reply(pwaUpdate.APP_BUILD)
    await act(async () => {
      await flush()
    })
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('ignores a superseded controller reply that says the page is stale', async () => {
    const first = deferredWorker()
    capture.controller = first.worker
    capture.opts?.onNeedReload?.()
    // A matching build takes over before the first worker answers.
    capture.controller = waitingWorker(pwaUpdate.APP_BUILD)
    capture.opts?.onNeedReload?.()
    // The superseded worker's stale reply must not reload an up-to-date page.
    first.reply('build-other')
    await act(async () => {
      await flush()
    })
    expect(capture.hardReload).not.toHaveBeenCalled()
  })

  it('lets reloadToUpdate own the reload instead of workbox', async () => {
    capture.getRegistration.mockResolvedValue(undefined)
    await act(async () => pwaUpdate.reloadToUpdate())
    capture.opts?.onNeedReload?.()
    expect(capture.hardReload).not.toHaveBeenCalled()
    // Finish the reload so its 3s self-heal timer cannot leak into a later test.
    const onChange = capture.addEventListener.mock.calls.find(([type]) => type === 'controllerchange')?.[1]
    await act(async () => onChange())
  })

  it('shows the banner when the waiting worker never answers', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    capture.getRegistration.mockResolvedValue({ waiting: waitingWorker(null) })
    act(() => {
      capture.opts?.onNeedRefresh?.()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(result.current).toBe('update-available')
  })

  it('shows the banner when there is no registration to inspect', async () => {
    capture.getRegistration.mockResolvedValue(undefined)
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')
  })

  it('shows the banner when the registration has no waiting worker', async () => {
    capture.getRegistration.mockResolvedValue({ waiting: null })
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')
  })

  it('shows the banner when the worker replies with no usable build', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    const waiting = {
      state: 'installed',
      postMessage: vi.fn((_message: unknown, transfer?: unknown[]) => {
        const port = transfer?.[0] as FakePort | undefined
        queueMicrotask(() => port?.postMessage({ type: 'SOMETHING_ELSE' }))
        queueMicrotask(() => port?.postMessage({ type: 'SW_BUILD', build: 42 }))
      }),
      addEventListener: vi.fn(),
    }
    capture.getRegistration.mockResolvedValue({ waiting })
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')
  })

  it('folds a notification into the in-flight query instead of restarting it', async () => {
    vi.useFakeTimers()
    capture.getRegistration.mockResolvedValue({ waiting: waitingWorker(null) })
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(capture.getRegistration).toHaveBeenCalledTimes(1)
    // The folded notification re-runs the check once the first query settles.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(capture.getRegistration).toHaveBeenCalledTimes(2)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(result.current).toBe('update-available')
  })

  it('shows the banner when the worker channel cannot be used', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    capture.getRegistration.mockResolvedValue({
      waiting: {
        state: 'installed',
        postMessage: vi.fn(() => {
          throw new DOMException('gone', 'InvalidStateError')
        }),
        addEventListener: vi.fn(),
      },
    })
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('update-available')
  })

  it('never downgrades an in-flight update reload back to the prompt', async () => {
    capture.getRegistration.mockResolvedValue(undefined)
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => pwaUpdate.reloadToUpdate())
    const queriesBefore = capture.getRegistration.mock.calls.length
    await act(async () => {
      capture.opts?.onNeedRefresh?.()
      await flush()
    })
    expect(result.current).toBe('updating')
    expect(capture.getRegistration).toHaveBeenCalledTimes(queriesBefore)
    // Finish the reload so its 3s self-heal timer cannot leak into a later test.
    const onChange = capture.addEventListener.mock.calls.find(([type]) => type === 'controllerchange')?.[1]
    await act(async () => onChange())
  })

  it('flips to offline-ready on first install', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => capture.opts?.onOfflineReady?.())
    expect(result.current).toBe('offline-ready')
  })
})

describe('reloadToUpdate', () => {
  it('shows the updating state while the reload is in flight', async () => {
    const { result } = renderHook(() => pwaUpdate.usePwaUpdate())
    await act(async () => capture.opts?.onNeedRefresh?.())
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(result.current).toBe('updating')
  })

  it('posts SKIP_WAITING to the waiting worker', async () => {
    const waiting = { state: 'installed', postMessage: vi.fn(), addEventListener: vi.fn() }
    capture.getRegistration.mockResolvedValue({ waiting })
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('posts SKIP_WAITING to the installing worker when nothing is waiting', async () => {
    const installing = { state: 'installing', postMessage: vi.fn(), addEventListener: vi.fn() }
    capture.getRegistration.mockResolvedValue({ installing })
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(installing.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('reloads once the new worker reports activated', async () => {
    vi.useFakeTimers()
    const stateListeners: Array<() => void> = []
    const worker = {
      state: 'installing',
      postMessage: vi.fn(),
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        stateListeners.push(listener)
      }),
    }
    capture.getRegistration.mockResolvedValue({ waiting: worker })
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(capture.hardReload).not.toHaveBeenCalled()
    worker.state = 'activated'
    await act(async () => stateListeners.forEach((listener) => listener()))
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
    // The safety net must not fire a second reload.
    await act(async () => vi.advanceTimersByTime(3000))
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('reloads immediately when the worker already activated', async () => {
    const worker = { state: 'activated', postMessage: vi.fn(), addEventListener: vi.fn() }
    capture.getRegistration.mockResolvedValue({ waiting: worker })
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
    expect(worker.postMessage).not.toHaveBeenCalled()
  })

  it('ignores a redundant worker and falls back to the self-heal reload', async () => {
    vi.useFakeTimers()
    const stateListeners: Array<() => void> = []
    const worker = {
      state: 'installing',
      postMessage: vi.fn(),
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        stateListeners.push(listener)
      }),
    }
    capture.getRegistration.mockResolvedValue({ installing: worker })
    await act(async () => pwaUpdate.reloadToUpdate())
    worker.state = 'redundant'
    await act(async () => stateListeners.forEach((listener) => listener()))
    expect(capture.hardReload).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(3000))
    expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true })
  })

  it('still wires the controllerchange listener when no registration exists', async () => {
    capture.getRegistration.mockResolvedValue(undefined)
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(capture.addEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function),
      { once: true },
    )
  })

  it('reloads the page when the new worker takes control', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    const onChange = capture.addEventListener.mock.calls.find(([type]) => type === 'controllerchange')?.[1]
    expect(onChange).toBeTypeOf('function')
    await act(async () => onChange())
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('reloads when the new worker announces it has taken over', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    const onMessage = capture.addEventListener.mock.calls.find(([type]) => type === 'message')?.[1]
    expect(onMessage).toBeTypeOf('function')
    await act(async () => onMessage({ data: { type: 'SW_UPDATED' } }))
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('ignores worker messages that are not the update signal', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    const onMessage = capture.addEventListener.mock.calls.find(([type]) => type === 'message')?.[1]
    await act(async () => onMessage({ data: { type: 'PUSH_RECEIVED' } }))
    expect(capture.hardReload).not.toHaveBeenCalled()
  })

  it('dedupes the worker message and controllerchange into one reload', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    const onMessage = capture.addEventListener.mock.calls.find(([type]) => type === 'message')?.[1]
    const onChange = capture.addEventListener.mock.calls.find(([type]) => type === 'controllerchange')?.[1]
    await act(async () => {
      onMessage({ data: { type: 'SW_UPDATED' } })
      onChange()
    })
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('self-heals after 3s when the worker never takes control', async () => {
    vi.useFakeTimers()
    capture.getRegistrations.mockResolvedValue([{ unregister: capture.unregister }])
    capture.cachesKeys.mockResolvedValue(['precache'])
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(capture.hardReload).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(3000))
    // A plain reload risks re-serving the stale shell under the old worker;
    // the timeout nukes registrations and caches, then reloads busted.
    expect(capture.unregister).toHaveBeenCalledTimes(1)
    expect(capture.cachesDelete).toHaveBeenCalledWith('precache')
    expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true })
  })

  it('unsubscribes push before unregistering so the device can recreate it', async () => {
    vi.useFakeTimers()
    const pushUnsubscribe = vi.fn().mockResolvedValue(true)
    const pushGetSubscription = vi.fn().mockResolvedValue({ unsubscribe: pushUnsubscribe })
    capture.getRegistrations.mockResolvedValue([
      { pushManager: { getSubscription: pushGetSubscription }, unregister: capture.unregister }
    ])
    await act(async () => pwaUpdate.reloadToUpdate())
    await act(async () => vi.advanceTimersByTime(3000))

    expect(pushGetSubscription).toHaveBeenCalled()
    expect(pushUnsubscribe).toHaveBeenCalled()
    expect(capture.unregister).toHaveBeenCalled()
  })

  it('self-heals when a registration has no waiting or installing worker', async () => {
    // The frozen-page case: the worker already activated while we were away, so
    // there is nothing left to skip and no controllerchange will ever fire.
    vi.useFakeTimers()
    capture.getRegistration.mockResolvedValue({ waiting: null, installing: null })
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(capture.hardReload).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(2999))
    expect(capture.hardReload).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(1))
    expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true })
  })

  it('cancels the 3s fallback once the new worker takes control', async () => {
    vi.useFakeTimers()
    await act(async () => pwaUpdate.reloadToUpdate())
    const onChange = capture.addEventListener.mock.calls.find(([type]) => type === 'controllerchange')?.[1]
    await act(async () => onChange())
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(3000))
    expect(capture.hardReload).toHaveBeenCalledTimes(1)
  })

  it('ignores a second tap while a reload is already in flight', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    await act(async () => pwaUpdate.reloadToUpdate())
    expect(capture.getRegistration).toHaveBeenCalledTimes(1)
  })

  it('stamps the pending-update marker with the build being left', async () => {
    await act(async () => pwaUpdate.reloadToUpdate())
    // DAMP: literal key so a rename breaks this test on purpose.
    expect(localStorage.getItem('pwa-update-pending')).toBe(pwaUpdate.APP_BUILD)
  })
})

describe('runBuildHandshake', () => {
  const deps = () => ({
    writeBuild: vi.fn(),
    clearPending: vi.fn(),
    heal: vi.fn(),
  })

  it('records the build on first load and heals nothing', () => {
    const d = deps()
    pwaUpdate.runBuildHandshake(null, null, 'build-a', false, d)
    expect(d.writeBuild).toHaveBeenCalledTimes(1)
    expect(d.clearPending).not.toHaveBeenCalled()
    expect(d.heal).not.toHaveBeenCalled()
  })

  it('accepts a new build and clears the pending marker', () => {
    const d = deps()
    pwaUpdate.runBuildHandshake('build-a', 'build-a', 'build-b', false, d)
    expect(d.writeBuild).toHaveBeenCalledTimes(1)
    expect(d.clearPending).toHaveBeenCalledTimes(1)
    expect(d.heal).not.toHaveBeenCalled()
  })

  it('heals when the update reload re-served the same build', () => {
    const d = deps()
    pwaUpdate.runBuildHandshake('build-a', 'build-a', 'build-a', false, d)
    expect(d.heal).toHaveBeenCalledTimes(1)
    expect(d.writeBuild).not.toHaveBeenCalled()
  })

  it('does nothing on a normal reload with no pending update', () => {
    const d = deps()
    pwaUpdate.runBuildHandshake('build-a', null, 'build-a', false, d)
    expect(d.heal).not.toHaveBeenCalled()
    expect(d.writeBuild).not.toHaveBeenCalled()
    expect(d.clearPending).not.toHaveBeenCalled()
  })

  it('heals at most once per session', () => {
    const d = deps()
    pwaUpdate.runBuildHandshake('build-a', 'build-a', 'build-a', true, d)
    expect(d.heal).not.toHaveBeenCalled()
  })
})

describe('boot handshake', () => {
  it('self-heals on boot when the last update reload did not take', async () => {
    const build = pwaUpdate.APP_BUILD
    capture.getRegistrations.mockResolvedValue([{ unregister: capture.unregister }])
    capture.cachesKeys.mockResolvedValue(['precache'])
    // DAMP: literal keys so a rename breaks this test on purpose.
    localStorage.setItem('pwa-build', build)
    localStorage.setItem('pwa-update-pending', build)
    vi.resetModules()
    pwaUpdate = await import('./pwaUpdate')
    await vi.waitFor(() => expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true }))
    expect(capture.unregister).toHaveBeenCalledTimes(1)
    expect(capture.cachesDelete).toHaveBeenCalledWith('precache')
  })

  it('does not heal on a normal cold start', async () => {
    localStorage.setItem('pwa-build', pwaUpdate.APP_BUILD)
    vi.resetModules()
    pwaUpdate = await import('./pwaUpdate')
    // Deterministic: the boot heal path is microtask-driven (no timers), so
    // draining the queue proves no heal was scheduled — no real-time sleep.
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(capture.getRegistrations).not.toHaveBeenCalled()
    expect(capture.hardReload).not.toHaveBeenCalled()
    expect(capture.unregister).not.toHaveBeenCalled()
  })

  it('survives disabled storage without breaking registration', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    try {
      vi.resetModules()
      pwaUpdate = await import('./pwaUpdate')
      expect(capture.opts).not.toBeNull()
    } finally {
      vi.restoreAllMocks()
    }
  })
})

describe('selfHeal', () => {
  it('cleans up once per session but always reloads', async () => {
    // A later update attempt in the same tab must still reload after the
    // timeout — only the destructive cleanup is once-per-session.
    await act(async () => pwaUpdate.selfHeal())
    await act(async () => pwaUpdate.selfHeal())
    expect(capture.getRegistrations).toHaveBeenCalledTimes(1)
    expect(capture.hardReload).toHaveBeenCalledTimes(2)
    expect(capture.hardReload).toHaveBeenNthCalledWith(2, { bustCache: true })
  })

  it('still reloads busted when the nuke itself throws', async () => {
    capture.getRegistrations.mockRejectedValue(new Error('gone'))
    await act(async () => pwaUpdate.selfHeal())
    expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true })
  })

  it('cleans the caches even when an unregister rejects', async () => {
    capture.getRegistrations.mockResolvedValue([
      { unregister: vi.fn().mockRejectedValue(new Error('gone')) },
    ])
    capture.cachesKeys.mockResolvedValue(['precache'])
    await act(async () => pwaUpdate.selfHeal())
    expect(capture.cachesDelete).toHaveBeenCalledWith('precache')
    expect(capture.hardReload).toHaveBeenCalledWith({ bustCache: true })
  })

  it('keeps the cached shell and reloads plainly when offline', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true })
    try {
      await act(async () => pwaUpdate.selfHeal())
    } finally {
      Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true })
    }
    // Deleting the precache offline would brick the installed app until the
    // network returns; the plain reload keeps the old shell usable.
    expect(capture.getRegistrations).not.toHaveBeenCalled()
    expect(capture.cachesKeys).not.toHaveBeenCalled()
    expect(capture.hardReload).toHaveBeenCalledWith()
  })
})

describe('update re-checks', () => {
  function setVisible(visible: boolean) {
    Object.defineProperty(document, 'visibilityState', {
      value: visible ? 'visible' : 'hidden',
      configurable: true,
    })
  }

  it('re-checks for updates when the page becomes visible', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    capture.opts?.onRegisteredSW?.('sw.js', { update } as unknown as ServiceWorkerRegistration)
    setVisible(true)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('debounces rapid re-checks', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    capture.opts?.onRegisteredSW?.('sw.js', { update } as unknown as ServiceWorkerRegistration)
    setVisible(true)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('re-checks when the browser comes back online', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    capture.opts?.onRegisteredSW?.('sw.js', { update } as unknown as ServiceWorkerRegistration)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('swallows update-check failures', async () => {
    const update = vi.fn().mockRejectedValue(new Error('offline'))
    capture.opts?.onRegisteredSW?.('sw.js', { update } as unknown as ServiceWorkerRegistration)
    setVisible(true)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(update).toHaveBeenCalledTimes(1)
    // No unhandled rejection: the test process reaching the end proves it.
  })

  it('does not let a failed check throttle the online retry', async () => {
    const update = vi.fn().mockRejectedValue(new Error('offline'))
    capture.opts?.onRegisteredSW?.('sw.js', { update } as unknown as ServiceWorkerRegistration)
    setVisible(true)
    // Separate flushes: the throttle reset runs in the rejection microtask,
    // so the online retry must dispatch after it has settled.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('does nothing before the registration arrives', async () => {
    setVisible(true)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('online'))
    })
    expect(capture.hardReload).not.toHaveBeenCalled()
  })
})
