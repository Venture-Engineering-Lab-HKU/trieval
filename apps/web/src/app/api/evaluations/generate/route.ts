import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeEvaluationDepth } from '@/lib/evaluation-agent/persistence'
import { resolveProductionReviewerEngine } from '@/lib/evaluation-agent/reviewer-engine'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'

export const maxDuration = 300

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const { deck_id, visual_analysis, evaluation_depth } = await request.json()

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('status, enable_visual_analysis, team_id, cohort_id, submitted_by_user_id, requested_evaluation_mode')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }
    if (!await canAccessDeck({ authRole: auth.role, authUserId: auth.user.id, submittedByUserId: deck.submitted_by_user_id, cohortId: deck.cohort_id, db })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (deck.status === 'evaluating') {
      return NextResponse.json(
        { error: 'Evaluations are already running for this deck' },
        { status: 409 }
      )
    }

    if (deck.requested_evaluation_mode === 'human') {
      return NextResponse.json(
        { error: 'This submission is configured for human review only. AI evaluation is disabled.' },
        { status: 400 }
      )
    }

    const visualAnalysisFlag = typeof visual_analysis === 'boolean'
      ? visual_analysis
      : deck.enable_visual_analysis ?? false

    if (deck.enable_visual_analysis !== visualAnalysisFlag) {
      const { error: visualError } = await db
        .from('decks')
        .update({ enable_visual_analysis: visualAnalysisFlag })
        .eq('deck_id', deck_id)
      if (visualError) throw new Error('Unable to save evaluation options')
    }

    const jobId = await startEvaluationJob({
      db: jobDb,
      payload: {
        deckId: deck_id,
        teamId: deck.team_id,
        cohortId: deck.cohort_id ?? null,
        createdByUserId: auth.user.id,
        mode: 'standard',
        evaluationDepth: normalizeEvaluationDepth(evaluation_depth),
        reviewerSelection: 'random',
        requestedJudgeIds: [],
        avoidPreviousJudges: false,
        userNotes: null,
      },
    })
    await runEvaluationJob({ db: jobDb, jobId })

    return NextResponse.json({
      success: true,
      message: 'Evaluations generated successfully',
      reviewer_engine: resolveProductionReviewerEngine(),
      job_id: jobId,
    })
  } catch (error) {
    console.error('Evaluation generation error:', error)
    const message = error instanceof Error ? error.message : 'Failed to generate evaluations'
    return NextResponse.json(
      { error: message },
      { status: 500 }
    )
  }
}
