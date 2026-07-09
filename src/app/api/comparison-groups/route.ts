import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles, superAdminOnly } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import {
  getPanelName,
  isComparisonGroupJudgeAssignmentMode,
  isAllowedComparisonProvider,
  normalizeComparisonGroupJudgeAssignmentMode,
  fetchComparisonGroupSummary,
} from '@/lib/workspace/comparison-groups'
import {
  isComparisonTrack,
  normalizeComparisonTrack,
  type ComparisonTrack,
} from '@/lib/workspace/comparison-track'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { searchParams } = new URL(request.url)
    const cohortId = searchParams.get('cohort_id')

    if (auth.role !== 'super_admin') {
      if (!cohortId) {
        return NextResponse.json({ error: 'cohort_id is required' }, { status: 400 })
      }
      const owned = await assertCohortOwnership(cohortId, auth.user.id, db)
      if (!owned) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    let groupsQuery = db
      .from('comparison_groups')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (cohortId) {
      groupsQuery = groupsQuery.eq('cohort_id', cohortId)
    }

    const { data: groups, error } = await groupsQuery

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const groupList = groups || []
    const withCounts = await Promise.all(
      groupList.map(async (group) => {
        const summary = await fetchComparisonGroupSummary(db, group.group_id)
        return {
          ...group,
          track: normalizeComparisonTrack((group as { track?: unknown }).track),
          judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(
            (group as { judge_assignment_mode?: unknown }).judge_assignment_mode
          ),
          totals: summary?.totals || {
            total_decks: 0,
            uploaded: 0,
            assigned: 0,
            evaluating: 0,
            completed: 0,
            failed: 0,
            total_evaluations: 0,
          },
        }
      })
    )

    return NextResponse.json({ data: withCounts })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch comparison groups' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const {
      name,
      track,
      llm_provider,
      judge_assignment_mode,
      judge_ids,
    }: {
      name?: string
      track?: string
      llm_provider?: string
      judge_assignment_mode?: string
      judge_ids?: string[]
    } = body

    const normalizedName = name?.trim()
    if (!normalizedName) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 })
    }

    if (!isAllowedComparisonProvider(llm_provider)) {
      return NextResponse.json({ error: 'Invalid llm_provider' }, { status: 400 })
    }

    if (
      judge_assignment_mode != null &&
      !isComparisonGroupJudgeAssignmentMode(judge_assignment_mode)
    ) {
      return NextResponse.json(
        { error: 'Invalid judge_assignment_mode. Use fixed, flexible, or all.' },
        { status: 400 }
      )
    }

    const resolvedJudgeAssignmentMode = normalizeComparisonGroupJudgeAssignmentMode(
      judge_assignment_mode
    )

    let selectedTrack: ComparisonTrack = 'Others'
    if (track != null) {
      if (!isComparisonTrack(track)) {
        return NextResponse.json({ error: 'Invalid track. Use AI, Med, or Others.' }, { status: 400 })
      }
      selectedTrack = track
    }

    // Fixed mode: validate provided judge_ids (any count ≥ 1, any track)
    let uniqueJudgeIds: string[] = []
    if (resolvedJudgeAssignmentMode === 'fixed') {
      if (!Array.isArray(judge_ids) || judge_ids.length === 0) {
        return NextResponse.json({ error: 'At least 1 judge_id is required for fixed mode' }, { status: 400 })
      }

      uniqueJudgeIds = Array.from(new Set(judge_ids.map((v) => String(v).trim()).filter(Boolean)))
      if (uniqueJudgeIds.length === 0) {
        return NextResponse.json({ error: 'judge_ids must contain valid values' }, { status: 400 })
      }

      const { data: judges, error: judgesError } = await db
        .from('judges')
        .select('judge_id')
        .in('judge_id', uniqueJudgeIds)

      if (judgesError) {
        return NextResponse.json({ error: judgesError.message }, { status: 500 })
      }

      if ((judges || []).length !== uniqueJudgeIds.length) {
        return NextResponse.json({ error: 'One or more judge_ids are invalid' }, { status: 400 })
      }
    }

    const now = new Date().toISOString()

    const { data: group, error: groupError } = await db
      .from('comparison_groups')
      .insert({
        name: normalizedName,
        track: selectedTrack,
        judge_assignment_mode: resolvedJudgeAssignmentMode,
        status: 'draft',
        llm_provider,
        created_by_user_id: auth.user.id,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single()

    if (groupError || !group) {
      return NextResponse.json({ error: groupError?.message || 'Failed to create group' }, { status: 500 })
    }

    // Persist the fixed panel to comparison_group_judges
    if (resolvedJudgeAssignmentMode === 'fixed' && uniqueJudgeIds.length > 0) {
      const judgeRows = uniqueJudgeIds.map((judgeId, index) => ({
        group_id: group.group_id,
        judge_id: judgeId,
        panel_name: getPanelName(index),
        position: index + 1,
      }))

      const { error: groupJudgesError } = await db
        .from('comparison_group_judges')
        .insert(judgeRows)

      if (groupJudgesError) {
        await db.from('comparison_groups').delete().eq('group_id', group.group_id)
        return NextResponse.json({ error: groupJudgesError.message }, { status: 500 })
      }
    }

    return NextResponse.json({ success: true, group }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create comparison group' }, { status: 500 })
  }
}
