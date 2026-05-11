import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { retryEvaluationJob } from '@/lib/evaluation-agent/job-runner'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { jobId } = await params
    const { data: job, error } = await db
      .from('evaluation_jobs')
      .select('job_id, deck_id, status, decks(submitted_by_user_id)')
      .eq('job_id', jobId)
      .single()

    if (error || !job) {
      return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })
    }

    const deck = Array.isArray(job.decks) ? job.decks[0] : job.decks
    if (deck?.submitted_by_user_id !== auth.user.id) {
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
