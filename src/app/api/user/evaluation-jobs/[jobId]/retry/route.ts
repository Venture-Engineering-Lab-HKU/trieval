import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { requireAuth } from '@/lib/server-auth'
import { retryEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeAppRole } from '@/lib/auth'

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
      .single()

    if (error || !job) {
      return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })
    }

    const { data: deck } = await db
      .from('decks')
      .select('submitted_by_user_id, cohort_id')
      .eq('deck_id', job.deck_id)
      .maybeSingle()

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
      submittedByUserId: deck?.submitted_by_user_id,
      actingUserId: job.created_by_user_id,
      cohortId: deck?.cohort_id ?? job.cohort_id,
      db,
    })

    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (job.status === 'running' || job.status === 'queued') {
      return NextResponse.json({ error: 'Evaluation is already running' }, { status: 409 })
    }

    retryEvaluationJob({ db, jobId }).catch((caughtError) => {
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
