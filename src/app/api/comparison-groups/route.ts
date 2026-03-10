import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import {
  COMPARISON_GROUP_PANEL_NAMES,
  isAllowedComparisonProvider,
  fetchComparisonGroupSummary,
} from '@/lib/comparison-groups'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data: groups, error } = await db
      .from('comparison_groups')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const groupList = groups || []
    const withCounts = await Promise.all(
      groupList.map(async (group) => {
        const summary = await fetchComparisonGroupSummary(db, group.group_id)
        return {
          ...group,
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
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const {
      name,
      llm_provider,
      judge_ids,
    }: {
      name?: string
      llm_provider?: string
      judge_ids?: string[]
    } = body

    const normalizedName = name?.trim()
    if (!normalizedName) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 })
    }

    if (!isAllowedComparisonProvider(llm_provider)) {
      return NextResponse.json({ error: 'Invalid llm_provider' }, { status: 400 })
    }

    if (!Array.isArray(judge_ids) || judge_ids.length !== COMPARISON_GROUP_PANEL_NAMES.length) {
      return NextResponse.json({ error: 'Exactly 3 judge_ids are required' }, { status: 400 })
    }

    const uniqueJudgeIds = Array.from(new Set(judge_ids.map((value) => value.trim()).filter(Boolean)))
    if (uniqueJudgeIds.length !== COMPARISON_GROUP_PANEL_NAMES.length) {
      return NextResponse.json({ error: 'judge_ids must be 3 unique values' }, { status: 400 })
    }

    const { data: judges, error: judgesError } = await db
      .from('judges')
      .select('judge_id')
      .in('judge_id', uniqueJudgeIds)

    if (judgesError) {
      return NextResponse.json({ error: judgesError.message }, { status: 500 })
    }

    if ((judges || []).length !== COMPARISON_GROUP_PANEL_NAMES.length) {
      return NextResponse.json({ error: 'One or more judge_ids are invalid' }, { status: 400 })
    }

    const now = new Date().toISOString()

    const { data: group, error: groupError } = await db
      .from('comparison_groups')
      .insert({
        name: normalizedName,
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

    const judgeRows = uniqueJudgeIds.map((judgeId, index) => ({
      group_id: group.group_id,
      judge_id: judgeId,
      panel_name: COMPARISON_GROUP_PANEL_NAMES[index],
      position: index + 1,
    }))

    const { error: groupJudgesError } = await db
      .from('comparison_group_judges')
      .insert(judgeRows)

    if (groupJudgesError) {
      await db.from('comparison_groups').delete().eq('group_id', group.group_id)
      return NextResponse.json({ error: groupJudgesError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, group }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create comparison group' }, { status: 500 })
  }
}
