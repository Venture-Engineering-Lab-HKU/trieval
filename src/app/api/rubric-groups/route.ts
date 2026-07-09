import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles, superAdminOnly } from '@/lib/server-auth'
import { normalizeEvaluationMetrics, validateMetrics } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric } from '@/lib/types'

/**
 * GET /api/rubric-groups
 * List all rubric groups. Both super_admin and admin can read.
 * Admin (program lead) sees system groups (read-only) via RLS.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  const { data, error } = await db
    .from('rubric_groups')
    .select('*')
    .order('created_at', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ groups: data || [] })
}

/**
 * POST /api/rubric-groups
 * Create a new rubric group. Optionally seeded with provided metrics.
 * Body: { name, description?, metrics?, rejection_reasons? }
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly()) // Only super_admin creates system groups
  if ('response' in auth) return auth.response
  const db = auth.supabase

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

  const { data, error } = await db
    .from('rubric_groups')
    .insert({
      name: name.trim(),
      description: description?.trim() || null,
      metrics: seedMetrics,
      rejection_reasons: seedRejections,
      is_active: false,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'A rubric group with this name already exists' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ group: data }, { status: 201 })
}
