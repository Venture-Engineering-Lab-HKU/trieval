import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { normalizeEvaluationMetrics, validateMetrics } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric } from '@/lib/types'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET /api/cohorts/[id]/rubric-groups
 * Returns rubric groups for this cohort.
 * Both super_admin and the owning admin can read. System-level comparison/default
 * groups remain on the super-admin settings surface, not team-admin settings.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params

  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  const { data: settings } = await auth.supabase
    .from('cohort_evaluation_settings')
    .select('active_rubric_group_id')
    .eq('cohort_id', id)
    .maybeSingle()

  const { data, error } = await auth.supabase
    .from('rubric_groups')
    .select('*')
    .eq('cohort_id', id)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('[GET /api/cohorts/[id]/rubric-groups]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const activeRubricGroupId = (settings as { active_rubric_group_id?: string | null } | null)?.active_rubric_group_id ?? null
  const groups = (data || []).map((group) => ({
    ...group,
    is_active: group.group_id === activeRubricGroupId,
  }))

  return NextResponse.json({ groups })
}

/**
 * POST /api/cohorts/[id]/rubric-groups
 * Create a cohort-scoped rubric group.
 * Body: { name, description?, metrics?, rejection_reasons? }
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params

  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  const body = await request.json().catch(() => ({}))
  const { name, description, metrics, rejection_reasons } = body

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return NextResponse.json({ error: 'Group name is required' }, { status: 400 })
  }

  const seedMetrics: EvaluationMetric[] = Array.isArray(metrics) ? normalizeEvaluationMetrics(metrics) : []
  const seedRejections: string[] = Array.isArray(rejection_reasons) ? rejection_reasons : []
  if (seedMetrics.length > 0) {
    const validation = validateMetrics(seedMetrics)
    if (!validation.valid) {
      return NextResponse.json({ error: validation.errors.join(', ') }, { status: 400 })
    }
  }

  const { data, error } = await auth.supabase
    .from('rubric_groups')
    .insert({
      name: name.trim(),
      description: description?.trim() || null,
      metrics: seedMetrics,
      rejection_reasons: seedRejections,
      is_active: false,
      cohort_id: id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'A rubric group with this name already exists' }, { status: 409 })
    }
    console.error('[POST /api/cohorts/[id]/rubric-groups]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ group: data }, { status: 201 })
}
