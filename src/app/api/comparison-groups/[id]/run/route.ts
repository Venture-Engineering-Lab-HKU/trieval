import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import type { LLMProvider } from '@/lib/types'
import { requireRole } from '@/lib/server-auth'
import {
  COMPARISON_GROUP_PANEL_NAMES,
  isAllowedComparisonProvider,
  type ComparisonGroupJudgeRow,
  type ComparisonGroupRow,
} from '@/lib/comparison-groups'
import {
  judgeMatchesComparisonTrack,
  normalizeComparisonTrack,
  type ComparisonTrack,
} from '@/lib/comparison-track'

type DeckRow = {
  deck_id: string
  status: string
}

type AssignmentRow = {
  assignment_id: string
  judge_id: string | null
  assignment_type?: 'ai' | 'human' | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

type RunMode = 'pending' | 'failed' | 'all'
type JudgeRow = {
  judge_id: string
  comparison_tracks?: string[] | null
  expertise?: string | null
  traits?: unknown
}

function parseRunMode(value: unknown): RunMode {
  if (value === 'failed') return 'failed'
  if (value === 'all') return 'all'
  return 'pending'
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

    const body = await request.json().catch(() => ({}))
    const runMode = parseRunMode(body?.mode)
    const judgeIdsInput = Array.isArray(body?.judge_ids) ? body.judge_ids : null
    const requestedJudgeIds = judgeIdsInput
      ? Array.from(
          new Set(
            judgeIdsInput
              .map((value: unknown) => String(value).trim())
              .filter(Boolean)
          )
        )
      : null

    const { data: groupData, error: groupError } = await db
      .from('comparison_groups')
      .select('*')
      .eq('group_id', id)
      .single()

    if (groupError || !groupData) {
      return NextResponse.json({ error: 'Comparison group not found' }, { status: 404 })
    }

    const group: ComparisonGroupRow = {
      ...(groupData as ComparisonGroupRow),
      track: normalizeComparisonTrack((groupData as { track?: unknown }).track),
    }
    const selectedTrack: ComparisonTrack = group.track

    if (!isAllowedComparisonProvider(group.llm_provider)) {
      return NextResponse.json({ error: 'Group has invalid llm_provider' }, { status: 400 })
    }

    if (requestedJudgeIds && requestedJudgeIds.length !== COMPARISON_GROUP_PANEL_NAMES.length) {
      return NextResponse.json(
        { error: 'judge_ids must include exactly 3 unique judges' },
        { status: 400 }
      )
    }

    if (requestedJudgeIds) {
      const { data: judges, error: judgesError } = await db
        .from('judges')
        .select('judge_id, comparison_tracks, expertise, traits')
        .in('judge_id', requestedJudgeIds)

      if (judgesError) {
        return NextResponse.json({ error: judgesError.message }, { status: 500 })
      }

      if (((judges || []) as JudgeRow[]).length !== COMPARISON_GROUP_PANEL_NAMES.length) {
        return NextResponse.json({ error: 'One or more judge_ids are invalid' }, { status: 400 })
      }

      const mismatchedJudgeIds = ((judges || []) as JudgeRow[])
        .filter((judge) => !judgeMatchesComparisonTrack(judge, selectedTrack))
        .map((judge) => judge.judge_id)

      if (mismatchedJudgeIds.length > 0) {
        return NextResponse.json(
          {
            error: `Selected judges must match track ${selectedTrack}. Mismatch: ${mismatchedJudgeIds.join(', ')}`,
          },
          { status: 400 }
        )
      }

      const { error: clearError } = await db
        .from('comparison_group_judges')
        .delete()
        .eq('group_id', id)

      if (clearError) {
        return NextResponse.json({ error: clearError.message }, { status: 500 })
      }

      const judgeRows = requestedJudgeIds.map((judgeId, index) => ({
        group_id: id,
        judge_id: judgeId,
        panel_name: COMPARISON_GROUP_PANEL_NAMES[index],
        position: index + 1,
      }))

      const { error: insertJudgesError } = await db
        .from('comparison_group_judges')
        .insert(judgeRows)

      if (insertJudgesError) {
        return NextResponse.json({ error: insertJudgesError.message }, { status: 500 })
      }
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

    const groupJudgeIds = groupJudges.map((judge) => judge.judge_id)
    const effectiveRunMode: RunMode = requestedJudgeIds ? 'all' : runMode

    const { data: decksData, error: decksError } = await db
      .from('decks')
      .select('deck_id, status')
      .eq('comparison_group_id', id)

    if (decksError) {
      return NextResponse.json({ error: decksError.message }, { status: 500 })
    }

    const allDecks = (decksData || []) as DeckRow[]
    if (allDecks.length === 0) {
      return NextResponse.json({ error: 'No decks found in this comparison group' }, { status: 400 })
    }

    const candidateDecks =
      effectiveRunMode === 'failed'
        ? allDecks.filter((deck) => deck.status === 'failed')
        : allDecks

    if (candidateDecks.length === 0) {
      return NextResponse.json({
        success: true,
        group_id: id,
        mode: effectiveRunMode,
        deck_count: 0,
        message: 'No decks matched the selected run mode',
      })
    }

    const workloadDelta = new Map<string, number>()
    const deckIdsToGenerate: string[] = []

    for (const deck of candidateDecks) {
      const { data: existingAssignments, error: existingError } = await db
        .from('assignments')
        .select('assignment_id, judge_id, assignment_type, status')
        .eq('deck_id', deck.deck_id)

      if (existingError) {
        return NextResponse.json({ error: existingError.message }, { status: 500 })
      }

      const allAssignments = (existingAssignments || []) as AssignmentRow[]
      const existingAiAssignments = allAssignments.filter((row) => (row.assignment_type || 'ai') === 'ai')

      const shouldResetDeck = effectiveRunMode === 'all' || effectiveRunMode === 'failed'

      if (shouldResetDeck && existingAiAssignments.length > 0) {
        const aiAssignmentIds = existingAiAssignments.map((assignment) => assignment.assignment_id)
        await db
          .from('evaluations')
          .delete()
          .in('assignment_id', aiAssignmentIds)
      }

      const groupAssignments = existingAiAssignments.filter((row) =>
        row.judge_id ? groupJudgeIds.includes(row.judge_id) : false
      )

      const existingGroupJudgeIds = new Set(
        groupAssignments
          .map((row) => row.judge_id)
          .filter((value): value is string => Boolean(value))
      )

      const missingGroupJudges = groupJudges.filter(
        (groupJudge) => !existingGroupJudgeIds.has(groupJudge.judge_id)
      )

      let createdAssignments: AssignmentRow[] = []
      if (missingGroupJudges.length > 0) {
        const assignmentRows = missingGroupJudges.map((groupJudge) => ({
          deck_id: deck.deck_id,
          judge_id: groupJudge.judge_id,
          panel_name: groupJudge.panel_name,
          assignment_type: 'ai',
          status: 'pending',
        }))

        const { data: insertedAssignments, error: insertError } = await db
          .from('assignments')
          .insert(assignmentRows)
          .select('assignment_id, judge_id, assignment_type, status')

        if (insertError) {
          return NextResponse.json({ error: insertError.message }, { status: 500 })
        }

        createdAssignments = (insertedAssignments || []) as AssignmentRow[]
        assignmentRows.forEach((row) => {
          workloadDelta.set(row.judge_id, (workloadDelta.get(row.judge_id) || 0) + 1)
        })
      }

      const targetAssignments: AssignmentRow[] = [...groupAssignments, ...createdAssignments]
      if (targetAssignments.length === 0) {
        continue
      }

      const nonGroupAiAssignmentIds = existingAiAssignments
        .filter((row) => {
          if (!row.judge_id) return false
          return !groupJudgeIds.includes(row.judge_id)
        })
        .map((row) => row.assignment_id)

      if (nonGroupAiAssignmentIds.length > 0) {
        await db
          .from('assignments')
          .update({ status: 'failed' })
          .in('assignment_id', nonGroupAiAssignmentIds)
      }

      const targetAssignmentIds = targetAssignments.map((row) => row.assignment_id)

      if (shouldResetDeck) {
        await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', targetAssignmentIds)

        await db
          .from('decks')
          .update({ status: 'assigned' })
          .eq('deck_id', deck.deck_id)

        deckIdsToGenerate.push(deck.deck_id)
        continue
      }

      const failedAssignmentIds = targetAssignments
        .filter((assignment) => assignment.status === 'failed')
        .map((assignment) => assignment.assignment_id)

      if (failedAssignmentIds.length > 0) {
        await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', failedAssignmentIds)
      }

      const hasPendingAssignments = targetAssignments.some(
        (assignment) => assignment.status === 'pending'
      ) || failedAssignmentIds.length > 0

      const shouldQueue =
        hasPendingAssignments ||
        deck.status === 'uploaded' ||
        deck.status === 'assigned' ||
        deck.status === 'failed'

      if (shouldQueue) {
        if (deck.status === 'uploaded' || deck.status === 'failed') {
          await db
            .from('decks')
            .update({ status: 'assigned' })
            .eq('deck_id', deck.deck_id)
        }

        if (deck.status !== 'evaluating') {
          deckIdsToGenerate.push(deck.deck_id)
        }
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

    if (deckIdsToGenerate.length === 0) {
      return NextResponse.json({
        success: true,
        group_id: id,
        mode: effectiveRunMode,
        deck_count: 0,
        message: 'Nothing to evaluate for this run mode',
      })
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
      let failedCount = 0

      for (const deckId of deckIdsToGenerate) {
        try {
          await generateAllEvaluations(deckId, llmProvider, {
            visualAnalysis: false,
          }, db)
        } catch (error) {
          failedCount += 1
          console.error(`[comparison-run] deck failed ${deckId}:`, error)
        }
      }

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
      mode: effectiveRunMode,
      deck_count: deckIdsToGenerate.length,
      llm_provider: llmProvider,
      message:
        effectiveRunMode === 'all'
          ? 'Re-evaluation started for all decks'
          : effectiveRunMode === 'failed'
            ? 'Re-evaluation started for failed decks'
            : 'Evaluation started for pending decks',
    })
  } catch (error) {
    console.error('Failed to run comparison group:', error)
    return NextResponse.json({ error: 'Failed to run comparison group' }, { status: 500 })
  }
}
