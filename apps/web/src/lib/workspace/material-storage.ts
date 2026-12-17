/**
 * Founders' decks, images and videos live in private Storage buckets.
 *
 * `decks.file_url` (and `video_assets.source_url` for uploads) keeps each
 * object's canonical `/storage/v1/object/public/<bucket>/<path>` address as its
 * identifier: the Storage RLS helpers in migration 52 match on that text. The
 * address itself no longer opens. Every reader turns it into a short-lived
 * signed link first: the browser through `useMaterialUrl`, the server through
 * `material-storage-server.ts`. Links that are not workspace Storage objects
 * (bundled examples, YouTube, Loom) pass through unchanged.
 */

/** Buckets that hold submission material. Both are private after migration 55. */
export const MATERIAL_BUCKETS = ['pitch-decks', 'pitch-deck'] as const
export type MaterialBucket = typeof MATERIAL_BUCKETS[number]

export const materialAccessConfig = {
  /** Browser links and previews. They are re-signed a minute before expiry. */
  viewLinkSeconds: 10 * 60,
  /** Server downloads for scoring, the Jev reader, text extraction and video. */
  serverReadSeconds: 5 * 60,
  /** Links handed to an outside service that downloads the file itself (OCR). */
  externalServiceSeconds: 15 * 60,
  /** Decks cleaned up per batch after a competition's delete date. */
  deletionBatchSize: 200,
  /** Batches per clean-up run (the daily job stops early when nothing is due). */
  deletionMaxBatchesPerRun: 5,
} as const

export type MaterialObject = { bucket: MaterialBucket; path: string }

const STORAGE_OBJECT_PATH = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/

function isMaterialBucket(value: string): value is MaterialBucket {
  return (MATERIAL_BUCKETS as readonly string[]).includes(value)
}

/** The private Storage object behind a saved material link, or null when the
 * link is not a workspace Storage object (examples, hosted video, other sites). */
export function materialStorageObject(
  fileUrl: string | null | undefined,
  projectUrl: string | null | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
): MaterialObject | null {
  if (!fileUrl || !projectUrl) return null
  let url: URL, project: URL
  try {
    url = new URL(fileUrl)
    project = new URL(projectUrl)
  } catch {
    return null
  }
  if (url.origin !== project.origin || url.username || url.password) return null
  const match = url.pathname.match(STORAGE_OBJECT_PATH)
  if (!match || !isMaterialBucket(match[1])) return null
  let path: string
  try {
    path = decodeURIComponent(match[2])
  } catch {
    return null
  }
  if (path.split('/').some(part => !part || part === '.' || part === '..' || /[\\\x00-\x1f]/.test(part))) return null
  return { bucket: match[1], path }
}

/** True when the link needs a signed URL before anyone can open it. */
export function isPrivateMaterialUrl(fileUrl: string | null | undefined): boolean {
  return materialStorageObject(fileUrl) !== null
}
