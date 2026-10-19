import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { retryEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { claimEvaluationJob } from '@/lib/evaluation-agent/persistence'
import { dispatchEvaluation } from '@/lib/evaluation-agent/dispatch'

export const maxDuration = 300

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { jobId } = await params
    const { data: job, error } = await db
      .from('evaluation_jobs')
      .select('job_id, deck_id, cohort_id, created_by_user_id, status')
      .eq('job_id', jobId)
      .maybeSingle()

    if (error) return NextResponse.json({ error: 'Evaluation job unavailable' }, { status: 503 })
    if (!job) {
      return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('submitted_by_user_id, cohort_id')
      .eq('deck_id', job.deck_id)
      .maybeSingle()

    if (deckError) return NextResponse.json({ error: 'Version unavailable' }, { status: 503 })
    if (!deck) return NextResponse.json({ error: 'Version not found' }, { status: 404 })

    const allowed = await canAccessDeck({
      authRole: auth.profile.roles.includes('super_admin') ? 'super_admin' : auth.profile.role,
      authUserId: auth.user.id,
      submittedByUserId: deck?.submitted_by_user_id,
      actingUserId: job.created_by_user_id,
      cohortId: deck?.cohort_id ?? job.cohort_id,
      db,
    })

    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (job.status !== 'failed') {
      return NextResponse.json({ error: 'Only failed evaluations can be retried' }, { status: 409 })
    }

    const jobDb = createServiceRoleClient() || db
    if (!await claimEvaluationJob(jobDb, jobId, 'failed')) {
      return NextResponse.json({ error: 'Evaluation retry already claimed' }, { status: 409 })
    }
    dispatchEvaluation(() => retryEvaluationJob({ db: jobDb, jobId, claimed: true }), (caughtError) => {
      console.error('[evaluation-agent] Background retry failed:', caughtError)
    })

    return NextResponse.json({
      success: true,
      job_id: jobId,
      message: 'Evaluation retry started.',
    }, { status: 202 })
  } catch {
    return NextResponse.json({ error: 'Failed to retry evaluation' }, { status: 500 })
  }
}
