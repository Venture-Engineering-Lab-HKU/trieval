import type { SupabaseClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuth } from '@/lib/server-auth'
import { emptySection, parseSection, type GrowthSection, type SectionResource } from './contracts'

export class GrowthError extends Error {
  constructor(message: string, readonly status = 503, readonly committed: boolean | 'unknown' = false) { super(message) }
}
export async function growthAccess(request: NextRequest, versionId: string) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth
  if (!z.string().uuid().safeParse(versionId).success) return { response: NextResponse.json({ error: 'Version not found.' }, { status: 404 }) }
  const permission = await auth.supabase.rpc('workspace_security_deck', { p_deck: versionId, p_write: true })
  if (permission.error) return { response: NextResponse.json({ error: 'Submission permissions are unavailable. Try again or contact your workspace administrator.' }, { status: 503 }) }
  if (permission.data !== true) return { response: NextResponse.json({ error: 'Growth workspace is available to the submitter and authorized submission managers.' }, { status: 403 }) }
  return auth
}
export async function growthBody(request: Request) {
  const raw = await request.text()
  if (raw.length > 180000) throw new GrowthError('The saved workspace is too large.', 400)
  try { return JSON.parse(raw) as unknown } catch { throw new GrowthError('Invalid request details.', 400) }
}
export function growthFailure(error: unknown) {
  if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0]?.message || 'Check the entered details.', write_committed: false }, { status: 400 })
  const failure = error instanceof GrowthError ? error : new GrowthError('The workspace is unavailable. Reload before retrying.', 503, 'unknown')
  return NextResponse.json({ error: failure.message, write_committed: failure.committed }, { status: failure.status })
}
export async function growthCommand(db: SupabaseClient, command: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  let result
  try { result = await db.rpc(command, args) } catch { throw new GrowthError('Save acknowledgement unavailable. Reload before retrying.', 503, 'unknown') }
  if (result.error) {
    const code = result.error.code
    if (['PGRST202', '42P01', '42883'].includes(code)) throw new GrowthError('Saved growth workspaces are not enabled on this deployment. Contact your workspace administrator.')
    if (code === '42501') throw new GrowthError('You cannot change this submission workspace.', 403)
    if (code === '23505') throw new GrowthError('This workspace changed elsewhere. Your draft is retained; reload saved work before retrying.', 409)
    if (code === 'P0001') throw new GrowthError(result.error.message, 429)
    if (/^(22|23)/.test(code)) throw new GrowthError('Invalid workspace details. No changes were saved.', 400)
    throw new GrowthError('Save acknowledgement unavailable. Reload before retrying.', 503, 'unknown')
  }
  if (!result.data || typeof result.data !== 'object' || Array.isArray(result.data)) throw new GrowthError('Save acknowledgement unavailable. Reload before retrying.', 503, 'unknown')
  return result.data as Record<string, unknown>
}
export function sectionResource<K extends GrowthSection>(section: K, row: Record<string, unknown> | null): SectionResource<K> {
  if (!row) return { data: emptySection(section), revision: 0, updatedAt: null }
  try {
    const revision = z.number().int().min(1).parse(row.revision)
    const updatedAt = z.string().datetime({ offset: true }).parse(row.updated_at)
    return { data: parseSection(section, row.data), revision, updatedAt }
  } catch { throw new GrowthError('Saved workspace data could not be read. Nothing has been overwritten.') }
}
