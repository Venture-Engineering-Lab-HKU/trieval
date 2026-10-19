import type { SupabaseClient } from '@supabase/supabase-js'

export class WorkspaceWriteError extends Error {
  constructor(message: string, readonly status = 503, readonly committed: boolean | 'unknown' = 'unknown') { super(message) }
}

export async function workspaceRequestBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new WorkspaceWriteError('Request details must be an object.', 400, false)
  return body as Record<string, unknown>
}

/** A transport failure may follow a commit. Never compensate/delete resources
 * unless PostgreSQL explicitly rejected this transaction. */
export async function workspaceCommand<T extends Record<string, unknown>>(
  db: SupabaseClient, name: string, args: Record<string, unknown>, requiredKey: keyof T,
): Promise<T> {
  let result
  try { result = await db.rpc(name, args) } catch (error) {
    console.error('[workspace-command] RPC transport failed', {
      command: name,
      error: error instanceof Error ? error.message : 'Unknown transport error',
    })
    throw new WorkspaceWriteError('Save acknowledgement unavailable. Reload before retrying.')
  }
  if (result.error) {
    const code = result.error.code
    console.error('[workspace-command] RPC rejected', {
      command: name,
      code: code || 'unknown',
      message: result.error.message || 'Unknown database error',
    })
    if (code === 'PGRST202' || code === '42883') throw new WorkspaceWriteError('Workspace saves are not configured. Apply migration 51.', 503, false)
    if (code === '42501') throw new WorkspaceWriteError('You do not have permission for this change.', 403, false)
    if (code === 'P0002') throw new WorkspaceWriteError('Requested workspace resource is unavailable.', 404, false)
    if (code === '23505') throw new WorkspaceWriteError('This change conflicts with the current workspace state. Reload before retrying.', 409, false)
    if (['22023', '22P02', '22007', '22008', '23514', '23502', '22003'].includes(code)) throw new WorkspaceWriteError('Invalid workspace configuration; no changes were saved.', 400, false)
    if (/^(?:22|23|40|42)|^P0001$/.test(code ?? '')) throw new WorkspaceWriteError('Workspace transaction failed; no changes were saved.', 503, false)
    throw new WorkspaceWriteError('Save acknowledgement unavailable. Reload before retrying.')
  }
  const data = result.data
  if (!data || typeof data !== 'object' || Array.isArray(data) || data[requiredKey] == null || (requiredKey === 'success' && data.success !== true)) {
    throw new WorkspaceWriteError('Save acknowledgement unavailable. Reload before retrying.')
  }
  return data as T
}

export function workspaceWriteFailure(error: unknown) {
  const failure = error instanceof WorkspaceWriteError ? error : new WorkspaceWriteError('Save acknowledgement unavailable. Reload before retrying.')
  return { status: failure.status, body: { error: failure.message, write_committed: failure.committed } }
}
