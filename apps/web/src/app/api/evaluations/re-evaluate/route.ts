import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeEvaluationDepth } from '@/lib/evaluation-agent/persistence'
import { resolveProductionReviewerEngine } from '@/lib/evaluation-agent/reviewer-engine'
import { SYSTEM_EVALUATION_PROFILE_ID } from '@/lib/profiles/evaluation-profiles'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { dispatchEvaluation } from '@/lib/evaluation-agent/dispatch'

export const maxDuration = 300

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * POST /api/evaluations/re-evaluate
 * Re-run a deck through the production evaluation-agent pipeline.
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
      use_same_judges = true,
      visual_analysis,
      evaluation_depth,
      evaluation_profile_id,
      resume_failed_only = false,
    } = body

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckFetchError } = await db
      .from('decks')
      .select('status, enable_visual_analysis, team_id, cohort_id, submitted_by_user_id, requested_evaluation_mode')
      .eq('deck_id', deck_id)
      .single()

    if (deckFetchError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }
    if (!await canAccessDeck({ authRole: auth.role, authUserId: auth.user.id, submittedByUserId: deck.submitted_by_user_id, cohortId: deck.cohort_id, db })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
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

    const { data: latestJob, error: latestJobError } = await db
      .from('evaluation_jobs')
      .select('selected_judge_ids, evaluation_profile_id')
      .eq('deck_id', deck_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (latestJobError) throw new Error('Previous evaluation configuration unavailable')

    const requestedProfileId = typeof evaluation_profile_id === 'string' && evaluation_profile_id.trim()
      ? evaluation_profile_id.trim()
      : null
    const previousProfileId = typeof latestJob?.evaluation_profile_id === 'string'
      ? latestJob.evaluation_profile_id
      : null
    const effectiveProfileId = requestedProfileId ?? previousProfileId

    if (effectiveProfileId && effectiveProfileId !== SYSTEM_EVALUATION_PROFILE_ID) {
      let profileQuery = db
        .from('evaluation_profiles')
        .select('profile_id')
        .eq('profile_id', effectiveProfileId)
        .neq('status', 'archived')

      if (!deck.cohort_id && deck.submitted_by_user_id) {
        profileQuery = profileQuery.eq('owner_user_id', deck.submitted_by_user_id)
      }

      const { data: selectedProfile, error: profileError } = await profileQuery.maybeSingle()
      if (profileError || !selectedProfile) {
        return NextResponse.json(
          { error: 'The selected evaluation profile is unavailable for this submission' },
          { status: 400 }
        )
      }
    }

    const canonicalPreviousProfileId = previousProfileId || SYSTEM_EVALUATION_PROFILE_ID
    const canonicalSelectedProfileId = effectiveProfileId || SYSTEM_EVALUATION_PROFILE_ID
    const profileChanged = canonicalSelectedProfileId !== canonicalPreviousProfileId
    const shouldReuseJudges = Boolean((use_same_judges || resume_failed_only) && !profileChanged)

    const selectedJudgeIds = stringArray(latestJob?.selected_judge_ids)
    const reviewerSelection = shouldReuseJudges && selectedJudgeIds.length > 0 ? 'manual' : 'random'

    const jobId = await startEvaluationJob({
      db: jobDb,
      payload: {
        deckId: deck_id,
        teamId: deck.team_id,
        cohortId: deck.cohort_id ?? null,
        createdByUserId: auth.user.id,
        mode: 'standard',
        evaluationDepth: normalizeEvaluationDepth(evaluation_depth),
        reviewerSelection,
        requestedJudgeIds: reviewerSelection === 'manual' ? selectedJudgeIds : [],
        avoidPreviousJudges: !shouldReuseJudges && !profileChanged,
        userNotes: null,
        evaluationProfileId: effectiveProfileId,
      },
    })

    dispatchEvaluation(() => runEvaluationJob({ db: jobDb, jobId }), (error) => {
      console.error('Background re-evaluation failed:', error)
    })

    return NextResponse.json({
      success: true,
      message: shouldReuseJudges && selectedJudgeIds.length > 0
        ? 'Re-evaluation started with the previous judge panel'
        : 'Re-evaluation started with the active judge pool',
      reviewer_engine: resolveProductionReviewerEngine(),
      job_id: jobId,
      new_judges: reviewerSelection !== 'manual',
      evaluation_profile_id: effectiveProfileId,
      resume_failed_only,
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
