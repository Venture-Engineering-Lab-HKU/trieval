import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/cohort-utils'
import type { EvaluationMetric } from '@/lib/types'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET /api/cohorts/[id]/rubric-groups
 * Returns rubric groups for this cohort PLUS system-level groups (cohort_id IS NULL).
 * Both super_admin and the owning admin can read.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params

  if (auth.role === 'admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  // Fetch: cohort-scoped groups + system groups
  const { data, error } = await auth.supabase
    .from('rubric_groups')
    .select('*')
    .or(`cohort_id.eq.${id},cohort_id.is.null`)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('[GET /api/cohorts/[id]/rubric-groups]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ groups: data || [] })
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

  if (auth.role === 'admin') {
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

  const seedMetrics: EvaluationMetric[] = Array.isArray(metrics) ? metrics : []
  const seedRejections: string[] = Array.isArray(rejection_reasons) ? rejection_reasons : []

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
