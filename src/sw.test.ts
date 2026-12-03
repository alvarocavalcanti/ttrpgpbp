import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest'

const { registerRoute, createHandlerBoundToURL, NavigationRoute, offlineHandler } = vi.hoisted(() => {
  const registerRoute = vi.fn()
  const offlineHandler = vi.fn().mockReturnValue('index-handler')
  const createHandlerBoundToURL = vi.fn().mockReturnValue(offlineHandler)
  class NavigationRoute {
    handler: unknown
    constructor(handler: unknown) {
      this.handler = handler
    }
  }
  return { registerRoute, createHandlerBoundToURL, NavigationRoute, offlineHandler }
})

vi.mock('workbox-precaching', () => ({
  precacheAndRoute: vi.fn(),
  createHandlerBoundToURL,
}))
vi.mock('workbox-routing', () => ({ NavigationRoute, registerRoute }))

interface PushEventLike {
  data: { json: () => Record<string, unknown> } | null
  waitUntil: (p: Promise<unknown>) => void
}

let pushHandler: (event: PushEventLike) => void
let messageHandler: ((event: any) => void) | undefined
let notificationClickHandler: ((event: any) => void) | undefined

beforeAll(async () => {
  const origAdd = self.addEventListener.bind(self)
  const addEventListener = vi.fn(origAdd as unknown as (type: string, listener: unknown) => void)
  Object.defineProperty(self, 'addEventListener', { value: addEventListener, configurable: true })
  await import('./sw')
  const find = (type: string) => addEventListener.mock.calls.find(([t]) => t === type)?.[1]
  pushHandler = find('push') as (event: PushEventLike) => void
  messageHandler = find('message') as ((event: any) => void) | undefined
  notificationClickHandler = find('notificationclick') as ((event: any) => void) | undefined
})

function dispatchPush(payload: Record<string, unknown> | null, jsonImpl?: () => Record<string, unknown>) {
  const waitUntil = vi.fn()
  const data = payload === null
    ? null
    : { json: jsonImpl ?? (() => payload) }
  pushHandler({ data, waitUntil })
  return waitUntil
}

function dispatchMessage(payload: unknown, ports: Array<{ postMessage: ReturnType<typeof vi.fn> }> = []) {
  const waitUntil = vi.fn((p: Promise<unknown>) => p)
  messageHandler?.({ data: payload, waitUntil, ports })
  return waitUntil
}

function dispatchNotificationClick(data: unknown, clients: { url: string; focus?: ReturnType<typeof vi.fn> }[]) {
  const close = vi.fn()
  const waitUntil = vi.fn((p: Promise<unknown>) => p)
  const matchAll = vi.fn().mockResolvedValue(clients)
  const openWindow = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(self, 'clients', { value: { matchAll, openWindow }, configurable: true })
  notificationClickHandler?.({ notification: { close, data }, waitUntil })
  return { close, waitUntil, matchAll, openWindow }
}

describe('sw navigation fallback', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    offlineHandler.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function route() {
    return registerRoute.mock.calls[0][0] as { handler: (options: { request: Request }) => Promise<unknown> }
  }

  it('registers one navigation route with the pre-cached shell as fallback', async () => {
    await import('./sw')
    expect(registerRoute).toHaveBeenCalledTimes(1)
    expect(route()).toBeInstanceOf(NavigationRoute)
    expect(route().handler).toBeTypeOf('function')
    expect(createHandlerBoundToURL).toHaveBeenCalledWith('app-shell/index.html')
  })

  it('serves the network shell whenever online', async () => {
    fetchMock.mockResolvedValue({ ok: true, body: 'network-shell' })
    const request = new Request('https://app.example/channel/c1')
    await expect(route().handler({ request })).resolves.toEqual({ ok: true, body: 'network-shell' })
    expect(fetchMock).toHaveBeenCalledWith(request)
    expect(offlineHandler).not.toHaveBeenCalled()
  })

  it('falls back to the pre-cached shell when the network fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    const options = { request: new Request('https://app.example/channel/c1') }
    await expect(route().handler(options)).resolves.toBe('index-handler')
    expect(offlineHandler).toHaveBeenCalledWith(options)
  })

  it('passes a non-OK response through so unknown URLs return a real 404', async () => {
    // App/auth routes are rewritten to the shell (200) by public/_redirects;
    // anything else (a genuine 404) must reach the user, not be swapped for the
    // cached shell (issue #643).
    const notFound = { ok: false, status: 404 }
    fetchMock.mockResolvedValue(notFound)
    const options = { request: new Request('https://app.example/nope') }
    await expect(route().handler(options)).resolves.toBe(notFound)
    expect(offlineHandler).not.toHaveBeenCalled()
  })

  it('falls back to the pre-cached shell when the network stalls', async () => {
    vi.useFakeTimers()
    try {
      fetchMock.mockReturnValue(new Promise(() => {}))
      const options = { request: new Request('https://app.example/channel/c1') }
      const pending = route().handler(options)
      await vi.advanceTimersByTimeAsync(10_000)
      await expect(pending).resolves.toBe('index-handler')
      expect(offlineHandler).toHaveBeenCalledWith(options)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('sw push handler badge', () => {
  let showNotification: ReturnType<typeof vi.fn>
  let setAppBadge: ReturnType<typeof vi.fn>
  let postMessage: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    showNotification = vi.fn().mockResolvedValue(undefined)
    setAppBadge = vi.fn().mockResolvedValue(undefined)
    postMessage = vi.fn()
    Object.defineProperty(self, 'registration', {
      value: { showNotification },
      configurable: true,
      writable: true,
    })
    Object.defineProperty(self.navigator, 'setAppBadge', {
      value: setAppBadge,
      configurable: true,
    })
    Object.defineProperty(self, 'clients', {
      value: { matchAll: vi.fn().mockResolvedValue([{ postMessage }]) },
      configurable: true,
    })
  })

  it('shows the notification for any payload', () => {
    dispatchPush({ title: 'Hi', body: 'there', url: '/channel/c1' })
    expect(showNotification).toHaveBeenCalledWith(
      'Hi',
      expect.objectContaining({ body: 'there', badge: '/notification-badge.png' })
    )
  })

  it('notifies open tabs after handling a push', async () => {
    const waitUntil = dispatchPush({ title: 'Hi' })

    await waitUntil.mock.calls[0][0]

    expect(postMessage).toHaveBeenCalledWith({ type: 'PUSH_RECEIVED' })
  })

  it('sets the app badge when unreadCount present and badge enabled', () => {
    dispatchPush({ title: 'Hi', unreadCount: 3, badgeEnabled: true })
    expect(setAppBadge).toHaveBeenCalledWith(3)
  })

  it('does not set the badge when badge_enabled is false', () => {
    dispatchPush({ title: 'Hi', unreadCount: 3, badgeEnabled: false })
    expect(setAppBadge).not.toHaveBeenCalled()
  })

  it('does not set the badge when unreadCount is missing', () => {
    dispatchPush({ title: 'Hi', badgeEnabled: true })
    expect(setAppBadge).not.toHaveBeenCalled()
  })

  it('does not set the badge when the API is unsupported', () => {
    delete (self.navigator as unknown as Record<string, unknown>).setAppBadge
    const waitUntil = dispatchPush({ title: 'Hi', unreadCount: 3 })
    expect(setAppBadge).not.toHaveBeenCalled()
    expect(waitUntil).toHaveBeenCalled()
  })

  it('ignores a push event with null data', () => {
    const waitUntil = dispatchPush(null)
    expect(showNotification).not.toHaveBeenCalled()
    expect(setAppBadge).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  })

  it('ignores a push event whose data.json() throws', () => {
    const waitUntil = dispatchPush(null as never, () => { throw new Error('bad json') })
    expect(showNotification).not.toHaveBeenCalled()
    expect(setAppBadge).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  })
})

describe('sw message handler closes channel notifications', () => {
  let getNotifications: ReturnType<typeof vi.fn>
  let close: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    close = vi.fn()
    getNotifications = vi.fn().mockResolvedValue([
      { data: { url: '/channel/c1' }, close },
      { data: { url: '/channel/c1/extra' }, close },
      { data: { url: '/channel/c10' }, close },
      { data: { url: '/channel/c2' }, close },
      { data: { url: '/' }, close },
    ])
    Object.defineProperty(self, 'registration', {
      value: { getNotifications },
      configurable: true,
      writable: true,
    })
  })

  it('closes only the notification for Main', async () => {
    // Each notification gets its own spy: a call count alone would also pass
    // if the room's notification were the one closed.
    const mainClose = vi.fn()
    const roomClose = vi.fn()
    const otherClose = vi.fn()
    getNotifications = vi.fn().mockResolvedValue([
      { data: { url: '/channel/c1' }, close: mainClose },
      { data: { url: '/channel/c1/sub/r1' }, close: roomClose },
      { data: { url: '/channel/c10' }, close: otherClose },
    ])
    Object.defineProperty(self, 'registration', { value: { getNotifications }, configurable: true, writable: true })

    const waitUntil = dispatchMessage({ type: 'CLOSE_CHANNEL_NOTIFICATIONS', channelId: 'c1' })
    await waitUntil.mock.calls[0][0]

    // Reading Main leaves a room's ping alone: a room still unread keeps its
    // notification until that room is opened.
    expect(mainClose).toHaveBeenCalledTimes(1)
    expect(roomClose).not.toHaveBeenCalled()
    expect(otherClose).not.toHaveBeenCalled()
  })

  it('closes only the notification for the room that was read', async () => {
    const mainClose = vi.fn()
    const r1Close = vi.fn()
    const r2Close = vi.fn()
    getNotifications = vi.fn().mockResolvedValue([
      { data: { url: '/channel/c1' }, close: mainClose },
      { data: { url: '/channel/c1/sub/r1' }, close: r1Close },
      { data: { url: '/channel/c1/sub/r2' }, close: r2Close },
    ])
    Object.defineProperty(self, 'registration', { value: { getNotifications }, configurable: true, writable: true })

    const waitUntil = dispatchMessage({ type: 'CLOSE_CHANNEL_NOTIFICATIONS', channelId: 'c1', subChannelId: 'r1' })
    await waitUntil.mock.calls[0][0]

    expect(r1Close).toHaveBeenCalledTimes(1)
    expect(mainClose).not.toHaveBeenCalled()
    expect(r2Close).not.toHaveBeenCalled()
  })

  it('ignores messages without a channelId', async () => {
    const waitUntil = dispatchMessage({ type: 'CLOSE_CHANNEL_NOTIFICATIONS' })
    expect(waitUntil).not.toHaveBeenCalled()
    expect(getNotifications).not.toHaveBeenCalled()
  })

  it('ignores unrelated message types', async () => {
    const waitUntil = dispatchMessage({ type: 'SOMETHING_ELSE', channelId: 'c1' })
    expect(waitUntil).not.toHaveBeenCalled()
    expect(getNotifications).not.toHaveBeenCalled()
  })

  it('does not close notifications with a malformed url', async () => {
    getNotifications.mockResolvedValue([{ data: { url: 'http://[bad' }, close }])
    const waitUntil = dispatchMessage({ type: 'CLOSE_CHANNEL_NOTIFICATIONS', channelId: 'c1' })
    await waitUntil.mock.calls[0][0]

    expect(close).not.toHaveBeenCalled()
  })
})

describe('sw message handler skips waiting on update prompt', () => {
  let skipWaiting: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    skipWaiting = vi.fn()
    Object.defineProperty(self, 'skipWaiting', {
      value: skipWaiting,
      configurable: true,
    })
  })

  it('calls skipWaiting when the page taps the update CTA', () => {
    const waitUntil = dispatchMessage({ type: 'SKIP_WAITING' })
    expect(skipWaiting).toHaveBeenCalledTimes(1)
    expect(waitUntil).not.toHaveBeenCalled()
  })

  it('ignores other message types without skipping', () => {
    dispatchMessage({ type: 'CLOSE_CHANNEL_NOTIFICATIONS', channelId: 'c1' })
    expect(skipWaiting).not.toHaveBeenCalled()
  })
})

describe('sw build handshake', () => {
  it('reports the build it was compiled from over the reply port', () => {
    const port = { postMessage: vi.fn() }
    const waitUntil = dispatchMessage({ type: 'GET_BUILD' }, [port])
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'SW_BUILD', build: __APP_BUILD__ })
    expect(waitUntil).not.toHaveBeenCalled()
  })

  it('does not throw when the page sent no reply port', () => {
    expect(() => dispatchMessage({ type: 'GET_BUILD' })).not.toThrow()
  })
})

describe('sw activate handler notifies clients on update', () => {
  let claim: ReturnType<typeof vi.fn>
  let matchAll: ReturnType<typeof vi.fn>
  let postMessage: ReturnType<typeof vi.fn>
  let skipWaiting: ReturnType<typeof vi.fn>
  let activateHandler: ((event: { waitUntil: (p: Promise<unknown>) => void }) => void) | undefined
  let messageHandler: ((event: { data: unknown; waitUntil: (p: Promise<unknown>) => void }) => void) | undefined

  beforeEach(async () => {
    // Re-import the worker so its module-level `skipWaitingRequested` flag
    // starts false each test, then drive it through the captured handlers.
    vi.resetModules()
    vi.clearAllMocks()
    claim = vi.fn().mockResolvedValue(undefined)
    postMessage = vi.fn()
    matchAll = vi.fn().mockResolvedValue([{ url: 'https://app.example/channel/c1', postMessage }])
    skipWaiting = vi.fn()
    Object.defineProperty(self, 'clients', { value: { claim, matchAll }, configurable: true })
    Object.defineProperty(self, 'skipWaiting', { value: skipWaiting, configurable: true })

    const addEventListener = vi.fn(self.addEventListener.bind(self) as unknown as (type: string, listener: unknown) => void)
    Object.defineProperty(self, 'addEventListener', { value: addEventListener, configurable: true })
    await import('./sw')
    const find = (type: string) => addEventListener.mock.calls.find(([t]) => t === type)?.[1]
    activateHandler = find('activate') as ((event: { waitUntil: (p: Promise<unknown>) => void }) => void) | undefined
    messageHandler = find('message') as ((event: { data: unknown; waitUntil: (p: Promise<unknown>) => void }) => void) | undefined
  })

  it('claims clients without notifying on first install', async () => {
    const waitUntil = vi.fn((p: Promise<unknown>) => p)
    activateHandler?.({ waitUntil })
    await waitUntil.mock.calls[0][0]
    expect(claim).toHaveBeenCalledTimes(1)
    expect(matchAll).not.toHaveBeenCalled()
  })

  it('notifies open windows to reload after the update prompt CTA', async () => {
    messageHandler?.({ data: { type: 'SKIP_WAITING' }, waitUntil: vi.fn() })
    expect(skipWaiting).toHaveBeenCalledTimes(1)

    const waitUntil = vi.fn((p: Promise<unknown>) => p)
    activateHandler?.({ waitUntil })
    await waitUntil.mock.calls[0][0]

    expect(claim).toHaveBeenCalledTimes(1)
    expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true })
    expect(postMessage).toHaveBeenCalledWith({ type: 'SW_UPDATED' })
  })

  it('notifies every open window, not just the first', async () => {
    const second = vi.fn()
    matchAll.mockResolvedValue([
      { url: 'https://app.example/a', postMessage },
      { url: 'https://app.example/b', postMessage: second },
    ])
    messageHandler?.({ data: { type: 'SKIP_WAITING' }, waitUntil: vi.fn() })

    const waitUntil = vi.fn((p: Promise<unknown>) => p)
    activateHandler?.({ waitUntil })
    await waitUntil.mock.calls[0][0]

    expect(postMessage).toHaveBeenCalledWith({ type: 'SW_UPDATED' })
    expect(second).toHaveBeenCalledWith({ type: 'SW_UPDATED' })
  })
})

describe('sw notificationclick focuses the exact channel', () => {
  it('focuses a client whose path matches the notification url', async () => {
    const focus = vi.fn()
    const { waitUntil, openWindow } = dispatchNotificationClick({ url: '/channel/c1' }, [{ url: 'https://app.example/channel/c1', focus }])
    await waitUntil.mock.calls[0][0]
    expect(focus).toHaveBeenCalledTimes(1)
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('does not focus a client on a different-but-prefixed channel and falls back to openWindow', async () => {
    const focus = vi.fn()
    const { waitUntil, matchAll, openWindow } = dispatchNotificationClick({ url: '/channel/c1' }, [{ url: 'https://app.example/channel/c10', focus }])
    await waitUntil.mock.calls[0][0]
    expect(focus).not.toHaveBeenCalled()
    expect(matchAll).toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledWith('/channel/c1')
  })

  it('does not open a notification url that is not site-relative (#429)', async () => {
    const focus = vi.fn()
    for (const url of ['https://evil.example/channel/c1', '//evil.example/channel/c1', 'javascript:alert(1)', 'relative-no-slash', '']) {
      const { waitUntil, matchAll, openWindow } = dispatchNotificationClick({ url }, [{ url: 'https://app.example/channel/c1', focus }])
      await Promise.resolve()
      expect(waitUntil).not.toHaveBeenCalled()
      expect(matchAll).not.toHaveBeenCalled()
      expect(openWindow).not.toHaveBeenCalled()
      expect(focus).not.toHaveBeenCalled()
    }
  })

  it('ignores a truthy non-string notification url without throwing (review #438)', async () => {
    const focus = vi.fn()
    for (const url of [123, {}, [], true]) {
      const { waitUntil, matchAll, openWindow } = dispatchNotificationClick({ url }, [{ url: 'https://app.example/channel/c1', focus }])
      await Promise.resolve()
      expect(waitUntil).not.toHaveBeenCalled()
      expect(matchAll).not.toHaveBeenCalled()
      expect(openWindow).not.toHaveBeenCalled()
      expect(focus).not.toHaveBeenCalled()
    }
  })

  it('gracefully handles a malformed notification url', async () => {
    const focus = vi.fn()
    const { waitUntil, matchAll, openWindow } = dispatchNotificationClick({ url: 'http://[bad' }, [{ url: 'https://app.example/channel/c1', focus }])
    await Promise.resolve()
    expect(waitUntil).not.toHaveBeenCalled()
    expect(matchAll).not.toHaveBeenCalled()
    expect(focus).not.toHaveBeenCalled()
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('reports a clicked receipt when the notification carries one', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const { waitUntil, openWindow } = dispatchNotificationClick(
      {
        url: '/channel/c1',
        receipt: { eventId: 'e1', eventKind: 'message', subscriptionId: 's1', ackToken: 't1', receiptUrl: 'https://fn.example/push-receipt' }
      },
      []
    )
    await waitUntil.mock.calls[0][0]
    expect(openWindow).toHaveBeenCalledWith('/channel/c1')
    expect(fetchMock).toHaveBeenCalledWith('https://fn.example/push-receipt', expect.objectContaining({ method: 'POST' }))
    vi.unstubAllGlobals()
  })

  it('reports a clicked receipt even when the notification url is invalid', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const { waitUntil, matchAll } = dispatchNotificationClick(
      { url: 'https://evil.example', receipt: { subscriptionId: 's1', ackToken: 't1', receiptUrl: 'https://fn.example/push-receipt' } },
      []
    )
    await waitUntil.mock.calls[0][0]
    expect(matchAll).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
