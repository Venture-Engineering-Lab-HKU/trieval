import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeEvaluationDepth, normalizeEvaluationMode, normalizeReviewerSelection } from '@/lib/evaluation-agent/persistence'
import { normalizeAppRole } from '@/lib/auth'
import { normalizeStandardEvaluationRun } from '@/lib/evaluation-agent/standard-profile'

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}


export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { versionId } = await params
    const body = await request.json().catch(() => ({}))
    if ((body as { standard_run?: { document_representation?: unknown } }).standard_run?.document_representation === 'provider_native_pdf') {
      return NextResponse.json({ error: 'provider_native_pdf is a legacy representation and cannot be used for a new evaluation' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('deck_id, team_id, cohort_id, submitted_by_user_id, status, requested_evaluation_mode')
      .eq('deck_id', versionId)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Version not found' }, { status: 404 })
    }

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const allowed = await canAccessDeck({
      authRole: normalizeAppRole(profile.role),
      authUserId: auth.user.id,
      submittedByUserId: deck.submitted_by_user_id,
      cohortId: deck.cohort_id,
      db,
    })

    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (deck.status === 'evaluating') {
      return NextResponse.json({ error: 'This version is already being evaluated' }, { status: 409 })
    }

    if (deck.requested_evaluation_mode === 'human') {
      return NextResponse.json(
        { error: 'This team is configured for human review only. AI evaluation is disabled for this submission.' },
        { status: 400 }
      )
    }

    const jobId = await startEvaluationJob({
      db: createServiceRoleClient() || db,
      payload: {
        deckId: versionId,
        teamId: deck.team_id,
        createdByUserId: auth.user.id,
        mode: normalizeEvaluationMode(body.mode),
        evaluationDepth: normalizeEvaluationDepth(body.evaluation_depth),
        reviewerSelection: normalizeReviewerSelection(body.reviewer_selection),
        requestedJudgeIds: stringArray(body.judge_ids),
        avoidPreviousJudges: Boolean(body.avoid_previous_judges),
        userNotes: typeof body.user_notes === 'string' ? body.user_notes.trim() : null,
        evaluationProfileId: typeof body.evaluation_profile_id === 'string' ? body.evaluation_profile_id : null,
        standardRun: normalizeStandardEvaluationRun(body.standard_run),
      },
    })

    runEvaluationJob({ db: createServiceRoleClient() || db, jobId }).catch((error) => {
      console.error('[evaluation-agent] Background evaluation failed:', error)
    })

    return NextResponse.json({
      success: true,
      job_id: jobId,
      status: 'queued',
      message: 'Evaluation started. This usually takes about a minute.',
    }, { status: 202 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to start evaluation' },
      { status: 500 }
    )
  }
}
