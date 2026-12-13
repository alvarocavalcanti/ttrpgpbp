import { describe, it, expect, vi } from 'vitest'
import {
  collectExpiredImages,
  isAuthorizedCleanupRequest,
  listAllObjects,
  listChannelImages,
  positiveRetentionDays,
  runCleanup,
  splitCleanupBatches,
} from './logic.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 0, 15)

describe('collectExpiredImages', () => {
  const now = Date.UTC(2026, 0, 15)

  it('returns paths older than the cutoff', () => {
    const files = [
      { path: 'c1/message/a.jpg', lastModified: new Date(now - 10 * DAY_MS).toISOString() },
      { path: 'c1/message/b.jpg', lastModified: new Date(now - 1 * DAY_MS).toISOString() },
    ]
    expect(collectExpiredImages(files, now - 7 * DAY_MS)).toEqual(['c1/message/a.jpg'])
  })

  it('keeps images newer than the cutoff', () => {
    const files = [
      { path: 'c1/message/a.jpg', lastModified: new Date(now - 1 * DAY_MS).toISOString() },
    ]
    expect(collectExpiredImages(files, now - 7 * DAY_MS)).toEqual([])
  })

  it('never deletes files without a usable lastModified', () => {
    const files = [
      { path: 'c1/avatar/x.jpg', lastModified: '' },
      { path: 'c1/avatar/y.jpg', lastModified: 'not-a-date' },
    ]
    expect(collectExpiredImages(files, now)).toEqual([])
  })

  it('holds back images in channels with an open abuse report', () => {
    const files = [
      { path: 'c1/message/a.jpg', lastModified: new Date(now - 10 * DAY_MS).toISOString() },
      { path: 'c2/message/b.jpg', lastModified: new Date(now - 10 * DAY_MS).toISOString() },
    ]
    expect(collectExpiredImages(files, now - 7 * DAY_MS, new Set(['c1']))).toEqual(['c2/message/b.jpg'])
  })
})

describe('cleanup authorization', () => {
  it('accepts only the expected secret header', () => {
    const request = new Request('https://example.com', { headers: { 'x-cleanup-secret': 'secret' } })
    expect(isAuthorizedCleanupRequest(request, 'secret')).toBe(true)
    expect(isAuthorizedCleanupRequest(request, 'wrong')).toBe(false)
    expect(isAuthorizedCleanupRequest(request, undefined)).toBe(false)
  })
})

describe('cleanup configuration and batching', () => {
  it('only enables positive integer retention values', () => {
    expect(positiveRetentionDays(30)).toBe(30)
    expect(positiveRetentionDays(0)).toBe(0)
    expect(positiveRetentionDays(-1)).toBe(0)
    expect(positiveRetentionDays(1.5)).toBe(0)
    expect(positiveRetentionDays('not a number')).toBe(0)
  })

  it('splits objects into deletion-sized batches', () => {
    const paths = Array.from({ length: 1001 }, (_, i) => `c1/message/${i}.jpg`)
    const batches = splitCleanupBatches(paths)
    expect(batches.map(batch => batch.length)).toEqual([500, 500, 1])
  })
})

describe('listAllObjects', () => {
  const makeObjects = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ name: `obj-${i}`, id: `id-${i}` }))

  function pagedList(count: number) {
    return vi.fn().mockImplementation((_path: string, { limit, offset }: { limit: number; offset: number }) =>
      Promise.resolve(makeObjects(count).slice(offset, offset + limit)),
    )
  }

  it('returns every object across multiple pages past the 1000 cap', async () => {
    const list = pagedList(2500)
    const objects = await listAllObjects(list, '')
    expect(objects).toHaveLength(2500)
    expect(list).toHaveBeenCalledWith('', { limit: 1000, offset: 0 })
    expect(list).toHaveBeenCalledWith('', { limit: 1000, offset: 1000 })
    expect(list).toHaveBeenCalledWith('', { limit: 1000, offset: 2000 })
  })

  it('returns objects from a single short page', async () => {
    const objects = await listAllObjects(pagedList(3), 'c1')
    expect(objects.map(o => o.name)).toEqual(['obj-0', 'obj-1', 'obj-2'])
  })

  it('returns an empty array when nothing is listed', async () => {
    expect(await listAllObjects(pagedList(0), 'c1')).toEqual([])
  })
})

describe('listChannelImages', () => {
  const file = (name: string, lastModified = '2026-01-01T00:00:00.000Z') => ({
    name,
    id: `file-${name}`,
    metadata: { lastModified },
  })
  const dir = (name: string) => ({ name, id: null })

  it('walks nested channel, room, and folder directories', async () => {
    const tree: Record<string, unknown[]> = {
      '': [dir('c1'), file('stray.jpg')],
      c1: [dir('message'), dir('rooms')],
      'c1/message': [file('main.jpg')],
      'c1/rooms': [dir('r1')],
      'c1/rooms/r1': [dir('message')],
      'c1/rooms/r1/message': [file('room.jpg')],
    }
    const list = vi.fn().mockImplementation((path: string) => Promise.resolve(tree[path] ?? []))

    const images = await listChannelImages(list)

    expect(images).toEqual([
      { path: 'c1/message/main.jpg', lastModified: '2026-01-01T00:00:00.000Z' },
      { path: 'c1/rooms/r1/message/room.jpg', lastModified: '2026-01-01T00:00:00.000Z' },
    ])
    expect(list).toHaveBeenCalledWith('c1/rooms/r1/message', { limit: 1000, offset: 0 })
  })

  it('keeps files without metadata (they are never deleted)', async () => {
    const tree: Record<string, unknown[]> = {
      '': [dir('c1')],
      c1: [dir('message')],
      'c1/message': [{ name: 'a.jpg', id: 'file-a', metadata: null }],
    }
    const list = vi.fn().mockImplementation((path: string) => Promise.resolve(tree[path] ?? []))

    expect(await listChannelImages(list)).toEqual([{ path: 'c1/message/a.jpg', lastModified: '' }])
  })

  it('does not descend past the depth guard', async () => {
    const tree: Record<string, unknown[]> = {
      '': [dir('c1')],
      c1: [dir('d1')],
      'c1/d1': [dir('d2')],
      'c1/d1/d2': [dir('d3')],
      'c1/d1/d2/d3': [dir('d4')],
      'c1/d1/d2/d3/d4': [dir('too-deep')],
      'c1/d1/d2/d3/d4/too-deep': [file('never.jpg')],
    }
    const list = vi.fn().mockImplementation((path: string) => Promise.resolve(tree[path] ?? []))

    await listChannelImages(list)

    expect(list).not.toHaveBeenCalledWith('c1/d1/d2/d3/d4/too-deep', expect.anything())
  })

  it('returns no images when the bucket root is empty', async () => {
    expect(await listChannelImages(async () => [])).toEqual([])
  })
})

describe('runCleanup', () => {
  it('does not list, audit, or delete while retention is disabled', async () => {
    const listImages = vi.fn()
    const auditBatch = vi.fn()
    const removeImages = vi.fn()

    await expect(runCleanup({
      getRetentionDays: async () => 0,
      listImages,
      auditBatch,
      markBatchDeleted: vi.fn(),
      markBatchFailed: vi.fn(),
      removeImages,
    })).resolves.toEqual({ deleted: 0, retentionDays: 0 })

    expect(listImages).not.toHaveBeenCalled()
    expect(auditBatch).not.toHaveBeenCalled()
    expect(removeImages).not.toHaveBeenCalled()
  })

  it('audits each batch before deleting and marks it complete', async () => {
    const paths = Array.from({ length: 501 }, (_, i) => `c1/message/${i}.jpg`)
    const auditBatch = vi.fn()
      .mockResolvedValueOnce('audit-1')
      .mockResolvedValueOnce('audit-2')
    const markBatchDeleted = vi.fn().mockResolvedValue(undefined)
    const removeImages = vi.fn().mockResolvedValue(undefined)

    await expect(runCleanup({
      getRetentionDays: async () => 7,
      listImages: async () => paths.map(path => ({ path, lastModified: new Date(NOW - 8 * DAY_MS).toISOString() })),
      auditBatch,
      markBatchDeleted,
      markBatchFailed: vi.fn(),
      removeImages,
    }, NOW, 'run-1')).resolves.toEqual({ deleted: 501, retentionDays: 7 })

    expect(auditBatch).toHaveBeenCalledTimes(2)
    expect(auditBatch.mock.calls[0][0]).toMatchObject({ runId: 'run-1', retentionDays: 7, objectPaths: paths.slice(0, 500) })
    expect(removeImages).toHaveBeenNthCalledWith(1, paths.slice(0, 500))
    expect(removeImages).toHaveBeenNthCalledWith(2, paths.slice(500))
    expect(markBatchDeleted).toHaveBeenCalledWith('audit-1')
    expect(markBatchDeleted).toHaveBeenCalledWith('audit-2')
  })

  it('skips images in channels protected by an open abuse report', async () => {
    const removeImages = vi.fn().mockResolvedValue(undefined)
    const auditBatch = vi.fn().mockResolvedValue('audit-1')
    const getProtectedChannelIds = vi.fn().mockResolvedValue(['c1'])

    await expect(runCleanup({
      getRetentionDays: async () => 7,
      listImages: async () => [
        { path: 'c1/message/held.jpg', lastModified: new Date(NOW - 8 * DAY_MS).toISOString() },
        { path: 'c2/message/gone.jpg', lastModified: new Date(NOW - 8 * DAY_MS).toISOString() },
      ],
      auditBatch,
      markBatchDeleted: vi.fn(),
      markBatchFailed: vi.fn(),
      removeImages,
      getProtectedChannelIds,
    }, NOW, 'run-1')).resolves.toEqual({ deleted: 1, retentionDays: 7 })

    expect(removeImages).toHaveBeenCalledWith(['c2/message/gone.jpg'])
    expect(auditBatch.mock.calls[0][0]).toMatchObject({ objectPaths: ['c2/message/gone.jpg'] })
  })

  it('rechecks protection before deleting a batch (report opened after the snapshot)', async () => {
    const removeImages = vi.fn().mockResolvedValue(undefined)
    const auditBatch = vi.fn().mockResolvedValue('audit-1')
    const getProtectedChannelIds = vi.fn()
      .mockResolvedValueOnce([]) // initial snapshot: nothing protected yet
      .mockResolvedValue(['c1']) // by deletion time, c1 has a pending report

    await expect(runCleanup({
      getRetentionDays: async () => 7,
      listImages: async () => [
        { path: 'c1/message/held.jpg', lastModified: new Date(NOW - 8 * DAY_MS).toISOString() },
        { path: 'c2/message/gone.jpg', lastModified: new Date(NOW - 8 * DAY_MS).toISOString() },
      ],
      auditBatch,
      markBatchDeleted: vi.fn(),
      markBatchFailed: vi.fn(),
      removeImages,
      getProtectedChannelIds,
    }, NOW, 'run-1')).resolves.toEqual({ deleted: 1, retentionDays: 7 })

    expect(removeImages).toHaveBeenCalledWith(['c2/message/gone.jpg'])
  })

  it('marks failed batches and stops before deleting later batches', async () => {    const markBatchFailed = vi.fn().mockResolvedValue(undefined)
    const removeImages = vi.fn().mockRejectedValue(new Error('storage unavailable'))
    const auditBatch = vi.fn().mockResolvedValue('audit-1')

    await expect(runCleanup({
      getRetentionDays: async () => 7,
      listImages: async () => [{ path: 'c1/message/1.jpg', lastModified: new Date(NOW - 8 * DAY_MS).toISOString() }],
      auditBatch,
      markBatchDeleted: vi.fn(),
      markBatchFailed,
      removeImages,
    }, NOW, 'run-1')).rejects.toThrow('storage unavailable')

    expect(markBatchFailed).toHaveBeenCalledWith('audit-1', 'storage unavailable')
  })
})
