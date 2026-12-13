// Pure logic for the cleanup-images edge function. Kept dependency-free so it
// can run in the Deno edge function and in vitest.

export interface ListedImage {
  path: string
  lastModified: string
}

export interface CleanupAuditEntry {
  runId: string
  retentionDays: number
  cutoffAt: string
  objectPaths: string[]
}

export interface CleanupDependencies {
  getRetentionDays: () => Promise<number>
  listImages: () => Promise<ListedImage[]>
  auditBatch: (entry: CleanupAuditEntry) => Promise<string>
  markBatchDeleted: (auditId: string) => Promise<void>
  markBatchFailed: (auditId: string, errorMessage: string) => Promise<void>
  removeImages: (paths: string[]) => Promise<void>
  // Channels with an open abuse report. Their images are exempt from cleanup so
  // evidence under review survives (the Privacy Policy promises it). Optional so
  // the pure logic and its tests stay dependency-free.
  getProtectedChannelIds?: () => Promise<string[]>
}

export const CLEANUP_BATCH_SIZE = 500

export interface StorageListOptions {
  limit: number
  offset: number
}

export interface ListedObject {
  id?: string | null
  name: string
  metadata?: Record<string, unknown> | null
}

// storage.list caps each call at 1000 objects; page by offset until a short
// page so every object under the prefix is returned, not just the first 1000.
export async function listAllObjects(
  list: (path: string, options: StorageListOptions) => Promise<ListedObject[]>,
  path: string,
  pageSize = 1000,
): Promise<ListedObject[]> {
  const all: ListedObject[] = []
  let offset = 0
  for (;;) {
    const page = await list(path, { limit: pageSize, offset })
    all.push(...page)
    if (page.length < pageSize) break
    offset += pageSize
  }
  return all
}

// How many directory levels below the bucket root the walk descends. Uploads
// live at `{channel}/{folder}` (2 levels) or `{channel}/rooms/{room}/{folder}`
// (4), so 5 leaves headroom without allowing a runaway tree to spin forever.
const MAX_WALK_DEPTH = 5

// Storage directories have id === null; files have a non-null id. Walks the
// whole tree, so images in `{channel}/{folder}` and `{channel}/rooms/{room}/{folder}`
// are found at any depth; stray files at the bucket root are skipped (every
// upload lives below a channel folder).
export async function listChannelImages(
  list: (path: string, options: StorageListOptions) => Promise<ListedObject[]>,
): Promise<ListedImage[]> {
  const images: ListedImage[] = []

  const walk = async (prefix: string, depth: number): Promise<void> => {
    const entries = await listAllObjects(list, prefix)
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.id === null) {
        if (depth < MAX_WALK_DEPTH) await walk(path, depth + 1)
        continue
      }
      if (prefix === '') continue
      images.push({
        path,
        lastModified: String(entry.metadata?.lastModified ?? ''),
      })
    }
  }

  await walk('', 0)
  return images
}

export function isAuthorizedCleanupRequest(request: Request, expectedSecret: string | undefined): boolean {
  return Boolean(expectedSecret && request.headers.get('x-cleanup-secret') === expectedSecret)
}

export function positiveRetentionDays(value: unknown): number {
  const days = Number(value)
  return Number.isInteger(days) && days > 0 ? days : 0
}

export function splitCleanupBatches(paths: string[], batchSize = CLEANUP_BATCH_SIZE): string[][] {
  const batches: string[][] = []
  for (let i = 0; i < paths.length; i += batchSize) {
    batches.push(paths.slice(i, i + batchSize))
  }
  return batches
}

export async function runCleanup(
  dependencies: CleanupDependencies,
  nowMs = Date.now(),
  runId = crypto.randomUUID(),
): Promise<{ deleted: number; retentionDays: number }> {
  const retentionDays = positiveRetentionDays(await dependencies.getRetentionDays())
  if (retentionDays === 0) return { deleted: 0, retentionDays: 0 }

  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000
  const protectedChannelIds = new Set(await dependencies.getProtectedChannelIds?.() ?? [])
  const expired = collectExpiredImages(await dependencies.listImages(), cutoffMs, protectedChannelIds)
  let deleted = 0

  for (const batch of splitCleanupBatches(expired)) {
    // Re-check protection right before deleting this batch: a report opened
    // after the initial snapshot must still hold its channel's images. This
    // narrows the window to the batch itself; a fully race-proof guarantee
    // would need a database-side retention hold.
    const stillProtected = new Set(await dependencies.getProtectedChannelIds?.() ?? [])
    const deletable = batch.filter(path => !stillProtected.has(path.split('/')[0]))
    if (deletable.length === 0) continue

    const auditId = await dependencies.auditBatch({
      runId,
      retentionDays,
      cutoffAt: new Date(cutoffMs).toISOString(),
      objectPaths: deletable,
    })

    try {
      await dependencies.removeImages(deletable)
      await dependencies.markBatchDeleted(auditId)
      deleted += deletable.length
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      await dependencies.markBatchFailed(auditId, errorMessage)
      throw error
    }
  }

  return { deleted, retentionDays }
}

// Returns the object paths older than the cutoff. Images without a usable
// lastModified are never deleted (a missing date must not nuke a file).
// Images inside a channel with an open abuse report are held back: the report
// may be under moderation or legal review, and the evidence must survive.
export function collectExpiredImages(
  files: ListedImage[],
  cutoffMs: number,
  protectedChannelIds: Set<string> = new Set(),
): string[] {
  return files
    .filter(f => {
      const t = new Date(f.lastModified).getTime()
      if (!(Number.isFinite(t) && t > 0 && t < cutoffMs)) return false
      const channelId = f.path.split('/')[0]
      return !protectedChannelIds.has(channelId)
    })
    .map(f => f.path)
}
