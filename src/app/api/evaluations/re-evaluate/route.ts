import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import type { LLMProvider } from '@/lib/types'

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

async function decrementJudgeWorkloads(judgeIds: string[]) {
  const uniqueJudgeIds = Array.from(new Set(judgeIds))
  if (uniqueJudgeIds.length === 0) return

  const { data: judges, error: fetchError } = await supabase
    .from('judges')
    .select('judge_id, current_workload')
    .in('judge_id', uniqueJudgeIds)

  if (fetchError || !judges) {
    console.error('Error fetching judges for workload decrement:', fetchError)
    return
  }

  for (const judge of judges) {
    const nextWorkload = Math.max(0, (judge.current_workload || 0) - 1)
    const { error: updateError } = await supabase
      .from('judges')
      .update({ current_workload: nextWorkload })
      .eq('judge_id', judge.judge_id)

    if (updateError) {
      console.error('Error decrementing workload for judge:', judge.judge_id, updateError)
    }
  }
}

async function incrementJudgeWorkloads(judges: Array<{ judge_id: string; current_workload: number }>) {
  for (const judge of judges) {
    const nextWorkload = (judge.current_workload || 0) + 1
    const { error: updateError } = await supabase
      .from('judges')
      .update({ current_workload: nextWorkload })
      .eq('judge_id', judge.judge_id)

    if (updateError) {
      console.error('Error incrementing workload for judge:', judge.judge_id, updateError)
    }
  }
}

/**
 * POST /api/evaluations/re-evaluate
 * Re-evaluate a deck with same or different judges/LLM
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { deck_id, llm_provider, use_same_judges = true, visual_analysis } = body

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const provider: LLMProvider = llm_provider || 'openai-gpt4'

    // Ensure deck exists and is not currently evaluating
    const { data: deck, error: deckFetchError } = await supabase
      .from('decks')
      .select('status, enable_visual_analysis')
      .eq('deck_id', deck_id)
      .single()

    if (deckFetchError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    if (deck.status === 'evaluating') {
      return NextResponse.json(
        { error: 'Evaluations already in progress for this deck' },
        { status: 409 }
      )
    }

    const visualAnalysisFlag = typeof visual_analysis === 'boolean'
      ? visual_analysis
      : deck.enable_visual_analysis ?? false

    // Step 1: Get current assignments for this deck
    const { data: existingAssignments, error: assignmentsError } = await supabase
      .from('assignments')
      .select('assignment_id, judge_id')
      .eq('deck_id', deck_id)

    if (assignmentsError) {
      throw new Error('Failed to fetch assignments')
    }

    // Step 2: Delete existing evaluations
    const existingAssignmentIds = existingAssignments?.map((a) => a.assignment_id) || []

    if (existingAssignmentIds.length > 0) {
      const { error: deleteEvalError } = await supabase
        .from('evaluations')
        .delete()
        .in('assignment_id', existingAssignmentIds)

      if (deleteEvalError) {
        console.error('Error deleting old evaluations:', deleteEvalError)
      }
    }

    // Step 3: Handle judge selection
    if (!use_same_judges) {
      // Delete old assignments
      if (existingAssignmentIds.length > 0) {
        const { error: deleteAssignError } = await supabase
          .from('assignments')
          .delete()
          .in('assignment_id', existingAssignmentIds)

        if (deleteAssignError) {
          console.error('Error deleting old assignments:', deleteAssignError)
        }

        // Reset old judges' workload
        const oldJudgeIds = existingAssignments?.map((a) => a.judge_id) || []
        await decrementJudgeWorkloads(oldJudgeIds)
      }

      // Create new assignments with different judges
      // Get available judges (least loaded)
      const { data: availableJudges, error: judgesError } = await supabase
        .from('judges')
        .select('judge_id, current_workload')
        .order('current_workload', { ascending: true })
        .limit(PANEL_NAMES.length)

      if (judgesError || !availableJudges || availableJudges.length < PANEL_NAMES.length) {
        throw new Error('Not enough judges available')
      }

      // Create new assignments
      const newAssignments = availableJudges.map((judge, index) => ({
        deck_id,
        judge_id: judge.judge_id,
        panel_name: PANEL_NAMES[index],
        status: 'pending',
      }))

      const { error: createError } = await supabase
        .from('assignments')
        .insert(newAssignments)

      if (createError) {
        throw new Error('Failed to create new assignments')
      }

      // Increment workload for new judges
      await incrementJudgeWorkloads(availableJudges)
    } else {
      // Use same judges - just reset assignments to pending
      if (existingAssignmentIds.length > 0) {
        const { error: resetError } = await supabase
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', existingAssignmentIds)

        if (resetError) {
          throw new Error('Failed to reset assignments')
        }
      }
    }

    // Step 4: Reset deck status
    const { error: deckError } = await supabase
      .from('decks')
      .update({ status: 'assigned', enable_visual_analysis: visualAnalysisFlag })
      .eq('deck_id', deck_id)

    if (deckError) {
      throw new Error('Failed to reset deck status')
    }

    // Step 5: Trigger evaluation generation
    generateAllEvaluations(deck_id, provider, {
      visualAnalysis: visualAnalysisFlag,
    }).catch((error) => {
      console.error('Background evaluation generation failed:', error)
    })

    return NextResponse.json({
      success: true,
      message: use_same_judges
        ? `Re-evaluating with same judges`
        : `Re-evaluating with 3 new judges`,
      assignments_count: use_same_judges ? existingAssignments?.length : PANEL_NAMES.length,
      llm_provider: provider,
      new_judges: !use_same_judges,
    })
  } catch (error: unknown) {
    console.error('Error in re-evaluate API:', error)
    const message = error instanceof Error ? error.message : 'Failed to re-evaluate'
    return NextResponse.json(
      { error: message },
      { status: 500 }
    )
  }
}
