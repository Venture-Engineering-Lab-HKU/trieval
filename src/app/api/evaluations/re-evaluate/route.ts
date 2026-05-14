import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import { getEffectiveCohortEvaluationSettings, getEffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { LLMProvider } from '@/lib/types'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

async function decrementJudgeWorkloads(db: SupabaseClient, judgeIds: string[]) {
  const uniqueJudgeIds = Array.from(new Set(judgeIds))
  if (uniqueJudgeIds.length === 0) return

  const { data: judges, error: fetchError } = await db
    .from('judges')
    .select('judge_id, current_workload')
    .in('judge_id', uniqueJudgeIds)

  if (fetchError || !judges) {
    console.error('Error fetching judges for workload decrement:', fetchError)
    return
  }

  for (const judge of judges) {
    const nextWorkload = Math.max(0, (judge.current_workload || 0) - 1)
    const { error: updateError } = await db
      .from('judges')
      .update({ current_workload: nextWorkload })
      .eq('judge_id', judge.judge_id)

    if (updateError) {
      console.error('Error decrementing workload for judge:', judge.judge_id, updateError)
    }
  }
}

async function incrementJudgeWorkloads(
  db: SupabaseClient,
  judges: Array<{ judge_id: string; current_workload: number }>
) {
  for (const judge of judges) {
    const nextWorkload = (judge.current_workload || 0) + 1
    const { error: updateError } = await db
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
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const body = await request.json()
    const {
      deck_id,
      llm_provider,
      use_same_judges = true,
      visual_analysis,
      resume_failed_only = false,
    } = body

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    if (resume_failed_only && !use_same_judges) {
      return NextResponse.json(
        { error: 'resume_failed_only only supports the existing judge assignments' },
        { status: 400 }
      )
    }

    // Ensure deck exists and is not currently evaluating
    const { data: deck, error: deckFetchError } = await db
      .from('decks')
      .select('status, enable_visual_analysis, team_id, cohort_id, requested_evaluation_mode')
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

    if (deck.requested_evaluation_mode === 'human') {
      return NextResponse.json(
        { error: 'This submission is configured for human review only. AI re-evaluation is disabled.' },
        { status: 400 }
      )
    }

    const settings = deck.cohort_id
      ? await getEffectiveCohortEvaluationSettings(deck.cohort_id, db)
      : await getEffectiveEvaluationSettings(deck.team_id, db)
    const provider: LLMProvider = llm_provider || settings.default_llm_provider

    const visualAnalysisFlag = typeof visual_analysis === 'boolean'
      ? visual_analysis
      : deck.enable_visual_analysis ?? false

    if (deck.cohort_id) {
      const { data: latestJob } = use_same_judges
        ? await db
            .from('evaluation_jobs')
            .select('selected_judge_ids')
            .eq('deck_id', deck_id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : { data: null }

      const selectedJudgeIds = Array.isArray(latestJob?.selected_judge_ids)
        ? latestJob.selected_judge_ids.filter((id): id is string => typeof id === 'string')
        : []

      const jobId = await startEvaluationJob({
        db: jobDb,
        payload: {
          deckId: deck_id,
          teamId: deck.team_id,
          cohortId: deck.cohort_id,
          createdByUserId: auth.user.id,
          mode: 'standard',
          reviewerSelection: use_same_judges && selectedJudgeIds.length > 0 ? 'manual' : 'random',
          requestedJudgeIds: use_same_judges ? selectedJudgeIds : [],
          avoidPreviousJudges: !use_same_judges,
          userNotes: null,
        },
      })

      runEvaluationJob({ db: jobDb, jobId }).catch((error) => {
        console.error('Background cohort re-evaluation failed:', error)
      })

      return NextResponse.json({
        success: true,
        message: 'Team-scoped re-evaluation started with the active custom rubric and judge pool',
        llm_provider: provider,
        job_id: jobId,
        new_judges: !use_same_judges,
        resume_failed_only,
      })
    }

    // Step 1: Get current assignments for this deck
    const { data: existingAssignments, error: assignmentsError } = await db
      .from('assignments')
      .select('assignment_id, judge_id, status, assignment_type')
      .eq('deck_id', deck_id)

    if (assignmentsError) {
      throw new Error('Failed to fetch assignments')
    }

    if (resume_failed_only) {
      const resumableAssignments = (existingAssignments || []).filter((assignment) => {
        const assignmentType = assignment.assignment_type || 'ai'
        return assignmentType === 'ai' &&
          Boolean(assignment.judge_id) &&
          (assignment.status === 'failed' || assignment.status === 'pending')
      })

      if (resumableAssignments.length === 0) {
        return NextResponse.json(
          { error: 'No failed or pending AI assignments to resume for this deck' },
          { status: 409 }
        )
      }

      const resumableAssignmentIds = resumableAssignments.map((assignment) => assignment.assignment_id)

      // Remove any stale evaluations tied to the assignments we are resuming, while preserving completed results.
      const { error: deleteEvalError } = await db
        .from('evaluations')
        .delete()
        .in('assignment_id', resumableAssignmentIds)

      if (deleteEvalError) {
        console.error('Error deleting stale resumed evaluations:', deleteEvalError)
      }

      const failedAssignmentIds = resumableAssignments
        .filter((assignment) => assignment.status === 'failed')
        .map((assignment) => assignment.assignment_id)

      if (failedAssignmentIds.length > 0) {
        const { error: resetError } = await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', failedAssignmentIds)

        if (resetError) {
          throw new Error('Failed to reset failed assignments')
        }
      }

      const { error: deckError } = await db
        .from('decks')
        .update({ status: 'assigned', enable_visual_analysis: visualAnalysisFlag })
        .eq('deck_id', deck_id)

      if (deckError) {
        throw new Error('Failed to reset deck status')
      }

      generateAllEvaluations(deck_id, provider, {
        visualAnalysis: visualAnalysisFlag,
      }, db).catch((error) => {
        console.error('Background failed-only resume failed:', error)
      })

      return NextResponse.json({
        success: true,
        message: `Resuming ${resumableAssignments.length} failed/pending AI evaluation(s) for this deck`,
        assignments_count: resumableAssignments.length,
        llm_provider: provider,
        new_judges: false,
        resume_failed_only: true,
      })
    }

    // Step 2: Delete existing evaluations
    const existingAssignmentIds = existingAssignments?.map((a) => a.assignment_id) || []

    if (existingAssignmentIds.length > 0) {
      const { error: deleteEvalError } = await db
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
        const { error: deleteAssignError } = await db
          .from('assignments')
          .delete()
          .in('assignment_id', existingAssignmentIds)

        if (deleteAssignError) {
          console.error('Error deleting old assignments:', deleteAssignError)
        }

        // Reset old judges' workload
        const oldJudgeIds = existingAssignments?.map((a) => a.judge_id) || []
        await decrementJudgeWorkloads(db, oldJudgeIds)
      }

      // Create new assignments with different judges
      // Get available judges (least loaded)
      const { data: availableJudges, error: judgesError } = await db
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

      const { error: createError } = await db
        .from('assignments')
        .insert(newAssignments)

      if (createError) {
        throw new Error('Failed to create new assignments')
      }

      // Increment workload for new judges
      await incrementJudgeWorkloads(db, availableJudges)
    } else {
      // Use same judges - just reset assignments to pending
      if (existingAssignmentIds.length > 0) {
        const { error: resetError } = await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', existingAssignmentIds)

        if (resetError) {
          throw new Error('Failed to reset assignments')
        }
      }
    }

    // Step 4: Reset deck status
    const { error: deckError } = await db
      .from('decks')
      .update({ status: 'assigned', enable_visual_analysis: visualAnalysisFlag })
      .eq('deck_id', deck_id)

    if (deckError) {
      throw new Error('Failed to reset deck status')
    }

    // Step 5: Trigger evaluation generation
    generateAllEvaluations(deck_id, provider, {
      visualAnalysis: visualAnalysisFlag,
    }, db).catch((error) => {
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
