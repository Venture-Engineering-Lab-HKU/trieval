import { NextResponse, type NextRequest } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'

// Who may use a team's Rubric tab: its managers and system admins, or a server
// job that sends the scoring-queue token (Supabase Vault, migration 54) in
// x-trieval-service-token, for scripted runs of a whole team.

export type RubricAccess = { db: SupabaseClient; userId: string | null } | { response: NextResponse }

export async function rubricAccess(request: NextRequest, cohortId: string): Promise<RubricAccess> {
  const db = createServiceRoleClient()
  if (!db) return { response: NextResponse.json({ error: 'The rubric study is unavailable right now.' }, { status: 503 }) }

  const serviceToken = request.headers.get('x-trieval-service-token')?.trim() || ''
  if (serviceToken) {
    const { data: matches, error } = await db.rpc('evaluation_queue_token_matches', { p_token: serviceToken })
    if (error || matches !== true) return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
    const { data: cohort } = await db.from('cohorts').select('cohort_id').eq('cohort_id', cohortId).maybeSingle()
    if (!cohort) return { response: NextResponse.json({ error: 'Team not found' }, { status: 404 }) }
    return { db, userId: null }
  }

  const auth = await requireAuth(request)
  if ('response' in auth) return { response: auth.response }
  const { data: profile } = await auth.supabase.from('profiles').select('role, is_active').eq('user_id', auth.user.id).maybeSingle()
  if (!profile?.is_active) return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  const canManage = normalizeAppRole(profile.role) === 'super_admin'
    || (await getCohortUserAccess(cohortId, auth.user.id, auth.supabase)).canManage
  if (!canManage) return { response: NextResponse.json({ error: 'Only team managers can use the rubric study' }, { status: 403 }) }
  return { db, userId: auth.user.id }
}
