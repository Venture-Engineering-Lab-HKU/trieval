import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { formatVersionName } from '@/lib/versions/version-format'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { jobId } = await params
    const { data: job, error: jobError } = await db
      .from('evaluation_jobs')
      .select(`
        job_id,
        deck_id,
        team_id,
        mode,
        status,
        current_step,
        selected_judge_ids,
        avoid_previous_judges,
        user_notes,
        error_message,
        created_at,
        started_at,
        completed_at,
        decks (
          deck_id,
          branch_name,
          branch_order,
          submitted_by_user_id
        )
      `)
      .eq('job_id', jobId)
      .single()

    if (jobError || !job) {
      return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })
    }

    const deck = Array.isArray(job.decks) ? job.decks[0] : job.decks
    if (deck?.submitted_by_user_id !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: events } = await db
      .from('evaluation_job_events')
      .select('event_id, step, status, message, created_at')
      .eq('job_id', jobId)
      .order('created_at', { ascending: true })

    const { data: report } = await db
      .from('evaluation_reports')
      .select('report_id, average_score, pass_count, reviewer_count, pass_rate, decision, created_at')
      .eq('job_id', jobId)
      .maybeSingle()

    return NextResponse.json({
      job: {
        job_id: job.job_id,
        deck_id: job.deck_id,
        status: job.status,
        current_step: job.current_step,
        error_message: job.error_message,
        created_at: job.created_at,
        started_at: job.started_at,
        completed_at: job.completed_at,
        version: deck ? {
          version_id: deck.deck_id,
          version_name: formatVersionName(deck.branch_name, deck.branch_order),
          order: deck.branch_order,
        } : null,
      },
      events: events || [],
      report: report || null,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load evaluation job' }, { status: 500 })
  }
}
