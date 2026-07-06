import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'

function scopedCohortId(judge: { traits?: unknown }): string | null {
  const traits = judge.traits && typeof judge.traits === 'object' ? judge.traits as Record<string, unknown> : {}
  return typeof traits.team_cohort_id === 'string' ? traits.team_cohort_id : null
}

function customJudgeBelongsToCohort(judge: { traits?: unknown }, cohortId: string): boolean {
  const cohortScope = scopedCohortId(judge)
  return !cohortScope || cohortScope === cohortId
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const db = createServiceRoleClient() || auth.supabase
    const cohortId = request.nextUrl.searchParams.get('cohort_id')
    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const role = normalizeAppRole(profile.role)

    const { data, error } = await db
      .from('judges')
      .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, current_workload, status, is_default_pool, display_order, persona_type')
      .neq('status', 'archived')
      .eq('is_default_pool', true)
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    let customJudgeOwnerIds = [auth.user.id]

    if (cohortId) {
      const [{ data: member }, { data: admin }, { data: cohort, error: cohortError }, { data: cohortAdmins }] = await Promise.all([
        db
          .from('cohort_members')
          .select('cohort_member_id')
          .eq('cohort_id', cohortId)
          .eq('user_id', auth.user.id)
          .maybeSingle(),
        db
          .from('cohort_admins')
          .select('cohort_admin_id')
          .eq('cohort_id', cohortId)
          .eq('user_id', auth.user.id)
          .maybeSingle(),
        db
          .from('cohorts')
          .select('admin_user_id, created_by')
          .eq('cohort_id', cohortId)
          .maybeSingle(),
        db
          .from('cohort_admins')
          .select('user_id')
          .eq('cohort_id', cohortId),
      ])

      if (cohortError || !cohort) {
        return NextResponse.json({ error: 'Team not found' }, { status: 404 })
      }

      const ownsCohort = cohort.admin_user_id === auth.user.id || cohort.created_by === auth.user.id
      if (!member && !admin && !ownsCohort && role !== 'super_admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }

      customJudgeOwnerIds = Array.from(new Set([
        cohort.admin_user_id,
        cohort.created_by,
        ...(cohortAdmins || []).map((row) => row.user_id),
        auth.user.id,
      ].filter((id): id is string => typeof id === 'string' && id.length > 0)))
    }

    const { data: customJudges, error: customError } = await db
      .from('custom_judges')
      .select('custom_judge_id, owner_user_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, is_default_pool, display_order, persona_type')
      .in('owner_user_id', customJudgeOwnerIds)
      .neq('status', 'archived')
      .eq('is_default_pool', true)
      .order('is_default_pool', { ascending: false })
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('updated_at', { ascending: false })

    if (customError) {
      return NextResponse.json({ error: customError.message }, { status: 500 })
    }

    return NextResponse.json({
      data: [
        ...(customJudges || [])
          .filter((judge) => {
            const ownerMatches = customJudgeOwnerIds.includes(judge.owner_user_id)
            if (!cohortId) return ownerMatches
            return ownerMatches || scopedCohortId(judge) === cohortId
          })
          .filter((judge) => !cohortId || customJudgeBelongsToCohort(judge, cohortId))
          .map((judge) => ({
          reviewer_id: `custom:${judge.custom_judge_id}`,
          name: judge.name,
          role_label: judge.role_label,
          title: judge.title,
          firm: judge.firm,
          expertise: judge.expertise,
          personality: judge.personality,
          investment_strategy: judge.investment_strategy,
          years_in_vc: judge.years_in_vc,
          source: 'custom',
          is_default_pool: judge.is_default_pool,
          display_order: judge.display_order,
          persona_type: judge.persona_type || 'custom',
        })),
        ...(data || []).map((judge) => ({
          reviewer_id: judge.judge_id,
          name: judge.name,
          role_label: judge.role_label,
          title: judge.title,
          firm: judge.firm,
          expertise: judge.expertise,
          personality: judge.personality,
          investment_strategy: judge.investment_strategy,
          years_in_vc: judge.years_in_vc,
          source: 'system',
          is_default_pool: judge.is_default_pool,
          display_order: judge.display_order,
          persona_type: judge.persona_type || 'synthetic',
        })),
      ],
    })
  } catch (error) {
    console.error('[GET /api/user/reviewers]', error)
    return NextResponse.json({ error: 'Failed to load reviewers' }, { status: 500 })
  }
}
