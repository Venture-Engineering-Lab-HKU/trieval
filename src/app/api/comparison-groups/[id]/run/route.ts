import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import type { LLMProvider } from '@/lib/types'
import { requireRole } from '@/lib/server-auth'
import {
  isAllowedComparisonProvider,
  type ComparisonGroupJudgeRow,
  type ComparisonGroupRow,
} from '@/lib/comparison-groups'

type DeckRow = {
  deck_id: string
  status: string
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Group id is required' }, { status: 400 })
    }

    const { data: groupData, error: groupError } = await db
      .from('comparison_groups')
      .select('*')
      .eq('group_id', id)
      .single()

    if (groupError || !groupData) {
      return NextResponse.json({ error: 'Comparison group not found' }, { status: 404 })
    }

    const group = groupData as ComparisonGroupRow

    if (!isAllowedComparisonProvider(group.llm_provider)) {
      return NextResponse.json({ error: 'Group has invalid llm_provider' }, { status: 400 })
    }

    const { data: groupJudgesData, error: groupJudgesError } = await db
      .from('comparison_group_judges')
      .select('judge_id, panel_name, position, judges (judge_id, name)')
      .eq('group_id', id)
      .order('position', { ascending: true })

    if (groupJudgesError) {
      return NextResponse.json({ error: groupJudgesError.message }, { status: 500 })
    }

    const groupJudges = (groupJudgesData || []) as ComparisonGroupJudgeRow[]
    if (groupJudges.length !== 3) {
      return NextResponse.json({ error: 'Comparison group must have exactly 3 judges' }, { status: 400 })
    }

    const { data: decksData, error: decksError } = await db
      .from('decks')
      .select('deck_id, status')
      .eq('comparison_group_id', id)

    if (decksError) {
      return NextResponse.json({ error: decksError.message }, { status: 500 })
    }

    const decks = (decksData || []) as DeckRow[]
    if (decks.length === 0) {
      return NextResponse.json({ error: 'No decks found in this comparison group' }, { status: 400 })
    }

    const workloadDelta = new Map<string, number>()

    for (const deck of decks) {
      const { data: existingAssignments, error: existingError } = await db
        .from('assignments')
        .select('assignment_id, judge_id, assignment_type, status')
        .eq('deck_id', deck.deck_id)

      if (existingError) {
        return NextResponse.json({ error: existingError.message }, { status: 500 })
      }

      const existingAiJudgeIds = new Set(
        (existingAssignments || [])
          .filter((row) => (row.assignment_type || 'ai') === 'ai')
          .map((row) => row.judge_id)
          .filter((value): value is string => Boolean(value))
      )

      const assignmentRows = groupJudges
        .filter((groupJudge) => !existingAiJudgeIds.has(groupJudge.judge_id))
        .map((groupJudge) => ({
          deck_id: deck.deck_id,
          judge_id: groupJudge.judge_id,
          panel_name: groupJudge.panel_name,
          assignment_type: 'ai',
          status: 'pending',
        }))

      if (assignmentRows.length > 0) {
        const { error: insertError } = await db
          .from('assignments')
          .insert(assignmentRows)

        if (insertError) {
          return NextResponse.json({ error: insertError.message }, { status: 500 })
        }

        assignmentRows.forEach((row) => {
          workloadDelta.set(row.judge_id, (workloadDelta.get(row.judge_id) || 0) + 1)
        })
      }

      if (deck.status === 'uploaded' || deck.status === 'failed') {
        await db
          .from('decks')
          .update({ status: 'assigned' })
          .eq('deck_id', deck.deck_id)
      }
    }

    const judgeIdsToUpdate = Array.from(workloadDelta.keys())
    if (judgeIdsToUpdate.length > 0) {
      const { data: judgeRows } = await db
        .from('judges')
        .select('judge_id, current_workload')
        .in('judge_id', judgeIdsToUpdate)

      for (const judge of judgeRows || []) {
        const delta = workloadDelta.get(judge.judge_id) || 0
        const nextWorkload = (judge.current_workload || 0) + delta
        await db
          .from('judges')
          .update({ current_workload: nextWorkload })
          .eq('judge_id', judge.judge_id)
      }
    }

    await db
      .from('comparison_groups')
      .update({
        status: 'running',
        started_at: new Date().toISOString(),
        completed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('group_id', id)

    const llmProvider = group.llm_provider as LLMProvider

    void (async () => {
      const results = await Promise.allSettled(
        decks.map((deck) =>
          generateAllEvaluations(deck.deck_id, llmProvider, {
            visualAnalysis: false,
          }, db)
        )
      )

      const failedCount = results.filter((result) => result.status === 'rejected').length
      await db
        .from('comparison_groups')
        .update({
          status: failedCount > 0 ? 'failed' : 'completed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('group_id', id)
    })().catch(async (error) => {
      console.error('Comparison group run failed:', error)
      await db
        .from('comparison_groups')
        .update({
          status: 'failed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('group_id', id)
    })

    return NextResponse.json({
      success: true,
      group_id: id,
      deck_count: decks.length,
      llm_provider: llmProvider,
      message: 'Comparison run started',
    })
  } catch (error) {
    console.error('Failed to run comparison group:', error)
    return NextResponse.json({ error: 'Failed to run comparison group' }, { status: 500 })
  }
}
