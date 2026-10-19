import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeEvaluationDepth } from '@/lib/evaluation-agent/persistence'

export const maxDuration = 300

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const { id } = await params
    const body = await request.json().catch(() => ({}))

    const { data: branch, error: branchError } = await db
      .from('decks')
      .select('deck_id, status, requested_evaluation_mode, team_id, cohort_id')
      .eq('deck_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .single()

    if (branchError || !branch) {
      return NextResponse.json({ error: 'Branch not found' }, { status: 404 })
    }

    if (branch.status === 'evaluating') {
      return NextResponse.json({ error: 'Evaluation is already running' }, { status: 409 })
    }

    if (branch.requested_evaluation_mode === 'human') {
      return NextResponse.json({
        success: true,
        message: 'Human review is queued for assignment.',
      })
    }

    const jobId = await startEvaluationJob({
      db: jobDb,
      payload: {
        deckId: id,
        teamId: branch.team_id,
        cohortId: branch.cohort_id ?? null,
        createdByUserId: auth.user.id,
        mode: 'standard',
        evaluationDepth: normalizeEvaluationDepth(body.evaluation_depth),
        reviewerSelection: 'random',
        requestedJudgeIds: [],
        avoidPreviousJudges: false,
        userNotes: typeof body.user_notes === 'string' ? body.user_notes.trim() : null,
      },
    })
    await runEvaluationJob({ db: jobDb, jobId })

    return NextResponse.json({
      success: true,
      message: 'Evaluation completed.',
      job_id: jobId,
    })
  } catch (error) {
    console.error('Customer branch evaluation failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to run evaluation'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
