import { storageRefusalMessage } from './materials'
import type { SupabaseClient } from '@supabase/supabase-js'
import { workspaceCommand, workspaceWriteFailure } from './write-command'

type StorageResult = { error: { message: string } | null }
export type WorkspaceUploadStorage = {
  upload: (path: string, file: File | Blob, options?: { contentType?: string; upsert?: boolean }) => PromiseLike<StorageResult>
  remove: (paths: string[]) => PromiseLike<StorageResult>
}

/** Direct SDK intake surfaces use the same authenticated transaction as the
 * API routes. The adapter retains explicit commit knowledge for compensation. */
export function persistUploadedMaterial(db: SupabaseClient, uploads: ReturnType<typeof createUploadAttempt>, command: Record<string, unknown>) {
  return uploads.persist<{ deck_id: string; team_id: string; version_id: string }>(async () => {
    try {
      return Response.json(await workspaceCommand(db, 'create_workspace_material', { p_command: command }, 'deck_id'))
    } catch (error) {
      const failure = workspaceWriteFailure(error)
      return Response.json(failure.body, { status: failure.status })
    }
  }, 'deck_id', 'Could not create submission')
}

/** Fresh, collision-resistant paths ensure cleanup cannot target an older
 * object with the same filename. Storage and PostgreSQL are not one transaction. */
export function createUploadAttempt(storage: WorkspaceUploadStorage, nonce = () => crypto.randomUUID()) {
  const owned = new Set<string>()
  let persistenceStarted = false, acknowledged = false

  async function cleanup() {
    if (persistenceStarted || acknowledged || owned.size === 0) return
    const paths = [...owned]
    try {
      const result = await storage.remove(paths)
      if (result.error) throw new Error('Cleanup failed')
      paths.forEach(path => owned.delete(path))
    } catch {
      throw new Error('Temporary upload cleanup failed. No database save was confirmed; contact the team before retrying.')
    }
  }

  return {
    async upload(path: string, file: File | Blob, options?: { contentType?: string }, compensateEarlier = true) {
      if (persistenceStarted || acknowledged) throw new Error('This upload attempt is already submitted')
      const dot = path.lastIndexOf('.'), slash = path.lastIndexOf('/')
      const uniquePath = dot > slash ? `${path.slice(0, dot)}-${nonce()}${path.slice(dot)}` : `${path}-${nonce()}`
      let result
      try { result = await storage.upload(uniquePath, file, { ...options, upsert: false }) } catch {
        if (compensateEarlier) await cleanup()
        throw new Error('Upload acknowledgement unavailable. Reload before retrying; the last file may have been stored.')
      }
      if (result.error) { if (compensateEarlier) await cleanup(); throw new Error(storageRefusalMessage(result.error, file instanceof File ? file.name : undefined) || result.error.message || 'Upload failed') }
      owned.add(uniquePath)
      return uniquePath
    },
    async persist<T extends Record<string, unknown>>(request: () => Promise<Response>, requiredId: keyof T & string, fallback: string): Promise<T> {
      persistenceStarted = true
      let response: Response, payload: Record<string, unknown>
      try {
        response = await request()
        const value: unknown = await response.json()
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid acknowledgement')
        payload = value as Record<string, unknown>
      } catch {
        throw new Error('Save acknowledgement unavailable. Uploaded files were retained; reload submissions before retrying.')
      }
      if (!response.ok) {
        if (payload.write_committed === false) {
          persistenceStarted = false
          await cleanup()
          throw new Error(typeof payload.error === 'string' ? payload.error : fallback)
        }
        throw new Error(`${typeof payload.error === 'string' ? payload.error : fallback} Uploaded files were retained; reload submissions before retrying.`)
      }
      if (typeof payload[requiredId] !== 'string' || !payload[requiredId]) {
        throw new Error('Save acknowledgement unavailable. Uploaded files were retained; reload submissions before retrying.')
      }
      acknowledged = true
      owned.clear()
      return payload as T
    },
    // For a failure before persistence starts (e.g. video/audio preparation).
    async fail(error: unknown): Promise<never> {
      await cleanup()
      throw error
    },
  }
}
