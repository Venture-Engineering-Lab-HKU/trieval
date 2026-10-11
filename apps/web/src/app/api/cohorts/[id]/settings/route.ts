import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership, getEffectiveCohortSettings } from '@/lib/workspace/cohort-utils'
import { normalizeEvaluationMetrics, validateMetrics } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric } from '@/lib/types'
import { workspaceCommand, workspaceWriteFailure } from '@/lib/workspace/write-command'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET /api/cohorts/[id]/settings
 * Returns the effective settings for a cohort (cohort overrides merged with system defaults).
 * Both super_admin and the owning admin can read.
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

  try {
    const effective = await getEffectiveCohortSettings(id, auth.supabase)

    // Also fetch team-owned rubric groups for callers that need a compact payload.
    const { data: cohortRubricGroups } = await auth.supabase
      .from('rubric_groups')
      .select('*')
      .eq('cohort_id', id)
      .order('created_at', { ascending: true })

    return NextResponse.json({
      settings: effective,
      rubricGroups: cohortRubricGroups || [],
    })
  } catch (err) {
    console.error('[GET /api/cohorts/[id]/settings]', err)
    return NextResponse.json({ error: 'Failed to fetch cohort settings' }, { status: 500 })
  }
}

/**
 * PUT /api/cohorts/[id]/settings
 * Upsert cohort-specific evaluation settings override.
 * Body fields are all optional — null means "inherit from system".
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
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
  const {
    evaluation_metrics,
    evaluation_prompt_template,
    visual_analysis_prompt_template,
    default_llm_provider,
    guidance_prompt,
    active_rubric_group_id,
    evaluation_profile_id,
  } = body

  if (auth.role !== 'super_admin') {
    const forbiddenFields = [
      'default_llm_provider',
    ].filter((field) => body[field] !== undefined)

    if (forbiddenFields.length > 0) {
      return NextResponse.json(
        { error: 'Team admins cannot manage LLM provider settings' },
        { status: 403 }
      )
    }
  }

  let normalizedEvaluationMetrics: EvaluationMetric[] | null | undefined
  if (evaluation_metrics !== undefined && evaluation_metrics !== null) {
    if (!Array.isArray(evaluation_metrics)) {
      return NextResponse.json({ error: 'evaluation_metrics must be an array or null' }, { status: 400 })
    }
    normalizedEvaluationMetrics = normalizeEvaluationMetrics(evaluation_metrics as EvaluationMetric[])
    const validation = validateMetrics(normalizedEvaluationMetrics)
    if (!validation.valid) {
      return NextResponse.json({ error: validation.errors.join(', ') }, { status: 400 })
    }
  } else if (evaluation_metrics === null) {
    normalizedEvaluationMetrics = null
  }

  if (active_rubric_group_id) {
    const { data: group, error: groupError } = await auth.supabase
      .from('rubric_groups')
      .select('group_id, cohort_id')
      .eq('group_id', active_rubric_group_id)
      .maybeSingle()

    if (groupError || !group) {
      return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
    }

    if ((group as { cohort_id: string | null }).cohort_id !== id) {
      return NextResponse.json(
        { error: 'Team admins can only activate rubrics owned by this team' },
        { status: 403 }
      )
    }
  }

  if (evaluation_profile_id) {
    const { data: profile, error: profileError } = await auth.supabase
      .from('evaluation_profiles')
      .select('profile_id, owner_user_id')
      .eq('profile_id', evaluation_profile_id)
      .neq('status', 'archived')
      .maybeSingle()

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Evaluation profile not found' }, { status: 404 })
    }

    if (auth.role !== 'super_admin' && profile.owner_user_id !== auth.user.id) {
      return NextResponse.json(
        { error: 'Team admins can only assign profiles they own' },
        { status: 403 }
      )
    }
  }

  const upsertPayload: Record<string, unknown> = {
    cohort_id: id,
    updated_at: new Date().toISOString(),
  }

  if (evaluation_metrics !== undefined) upsertPayload.evaluation_metrics = normalizedEvaluationMetrics
  if (evaluation_prompt_template !== undefined) upsertPayload.evaluation_prompt_template = evaluation_prompt_template
  if (visual_analysis_prompt_template !== undefined) upsertPayload.visual_analysis_prompt_template = visual_analysis_prompt_template
  if (default_llm_provider !== undefined) upsertPayload.default_llm_provider = default_llm_provider
  if (guidance_prompt !== undefined) upsertPayload.guidance_prompt = guidance_prompt
  if (active_rubric_group_id !== undefined) upsertPayload.active_rubric_group_id = active_rubric_group_id
  if (evaluation_profile_id !== undefined) upsertPayload.evaluation_profile_id = evaluation_profile_id || null

  try {
    const result = await workspaceCommand(auth.supabase, 'write_workspace_cohort_settings', {
      p_cohort_id: id, p_patch: upsertPayload,
    }, 'settings')
    return NextResponse.json(result)
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
