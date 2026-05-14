import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import { getEffectiveCohortEvaluationSettings, getEffectiveEvaluationSettings } from '@/lib/settings-manager'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const { deck_id, llm_provider, visual_analysis } = await request.json()

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('status, enable_visual_analysis, team_id, cohort_id, requested_evaluation_mode')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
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
      await db
        .from('decks')
        .update({ enable_visual_analysis: visualAnalysisFlag })
        .eq('deck_id', deck_id)
    }

    const settings = deck.cohort_id
      ? await getEffectiveCohortEvaluationSettings(deck.cohort_id, db)
      : await getEffectiveEvaluationSettings(deck.team_id, db)
    const resolvedProvider = llm_provider || settings.default_llm_provider

    if (deck.cohort_id) {
      const jobId = await startEvaluationJob({
        db: jobDb,
        payload: {
          deckId: deck_id,
          teamId: deck.team_id,
          cohortId: deck.cohort_id,
          createdByUserId: auth.user.id,
          mode: 'standard',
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
        llm_provider: resolvedProvider,
        job_id: jobId,
      })
    }

    // Generate evaluations asynchronously with specified LLM provider
    await generateAllEvaluations(deck_id, resolvedProvider, {
      visualAnalysis: visualAnalysisFlag,
    }, db)

    return NextResponse.json({
      success: true,
      message: 'Evaluations generated successfully',
      llm_provider: resolvedProvider,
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
