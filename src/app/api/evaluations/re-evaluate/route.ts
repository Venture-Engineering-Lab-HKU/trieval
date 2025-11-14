import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import type { LLMProvider } from '@/lib/types'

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
        if (oldJudgeIds.length > 0) {
          const { error: workloadError } = await supabase.rpc('decrement_workload', {
            judge_ids_array: oldJudgeIds
          })
          if (workloadError) {
            console.error('Error resetting judge workload:', workloadError)
          }
        }
      }

      // Create new assignments with different judges
      // Get available judges (least loaded)
      const { data: availableJudges, error: judgesError } = await supabase
        .from('judges')
        .select('judge_id, current_workload')
        .order('current_workload', { ascending: true })
        .limit(5)

      if (judgesError || !availableJudges || availableJudges.length < 5) {
        throw new Error('Not enough judges available')
      }

      // Create new assignments
      const newAssignments = availableJudges.map((judge) => ({
        deck_id,
        judge_id: judge.judge_id,
        status: 'pending',
      }))

      const { error: createError } = await supabase
        .from('assignments')
        .insert(newAssignments)

      if (createError) {
        throw new Error('Failed to create new assignments')
      }

      // Increment workload for new judges
      const newJudgeIds = availableJudges.map((j) => j.judge_id)
      const { error: incrementError } = await supabase.rpc('increment_workload', {
        judge_ids_array: newJudgeIds
      })
      if (incrementError) {
        console.error('Error incrementing workload:', incrementError)
      }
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
        : `Re-evaluating with 5 new judges`,
      assignments_count: use_same_judges ? existingAssignments?.length : 5,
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
