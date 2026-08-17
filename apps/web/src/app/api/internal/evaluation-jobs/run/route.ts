import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/server-auth'
import { runEvaluationJob } from '@/lib/evaluation-agent/job-runner'

export const runtime = 'nodejs'
export const maxDuration = 60

function authorized(request: NextRequest): boolean {
  const secret = process.env.TRIEVAL_WORKER_CONTROL_SECRET
  return Boolean(secret) && request.headers.get('authorization') === `Bearer ${secret}`
}

/**
 * Called only by the hosted Linux worker. The worker owns the durable parent
 * lease; this endpoint provides the web-only evaluator/runtime for one
 * resumable attempt and never starts fire-and-forget work.
 */
export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({})) as { job_id?: unknown }
  const jobId = typeof body.job_id === 'string' ? body.job_id : null
  if (!jobId) return NextResponse.json({ error: 'job_id is required' }, { status: 400 })
  const startedAt = Date.now()
  console.info('[evaluation-orchestration] attempt started', { job_id: jobId })

  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })

  const { data: job, error: jobError } = await db
    .from('evaluation_jobs')
    .select('job_id, deck_id, status, model_snapshot, document_representation')
    .eq('job_id', jobId)
    .maybeSingle()
  if (jobError) return NextResponse.json({ error: jobError.message }, { status: 500 })
  if (!job) return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'partial') {
    return NextResponse.json({ job_id: jobId, status: job.status })
  }

  const requestedRepresentation = job.document_representation || job.model_snapshot?.document_representation
  if (job.model_snapshot?.execution_engine !== 'Codex' || !requestedRepresentation) {
    return NextResponse.json({ error: 'This durable endpoint only supports controlled Codex evaluations.' }, { status: 409 })
  }

  // Representation preparation is a separate durable worker job. Do not hold
  // a Vercel invocation open while waiting for Poppler/OCR; the Linux worker
  // will retry this parent after the artifact is ready.
  const { data: artifact } = await db
    .from('deck_representation_artifacts')
    .select('artifact_id')
    .eq('deck_id', job.deck_id)
    .eq('representation_id', requestedRepresentation)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!artifact) {
    const { data: preparationJob } = await db
      .from('deck_representation_jobs')
      .select('status, error_message')
      .eq('deck_id', job.deck_id)
      .eq('representation_id', requestedRepresentation)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (preparationJob?.status === 'failed' || preparationJob?.status === 'cancelled') {
      const message = preparationJob.error_message || `Controlled ${requestedRepresentation} preparation failed.`
      await db.from('evaluation_jobs').update({
        status: 'failed',
        current_step: 'failed',
        error_message: message,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('job_id', jobId)
      await db.from('decks').update({ status: 'failed' }).eq('deck_id', job.deck_id)
      await db.from('evaluation_job_events').insert({ job_id: jobId, step: 'failed', status: 'failed', message })
      return NextResponse.json({ job_id: jobId, status: 'failed', error: message })
    }
    return NextResponse.json({
      job_id: jobId,
      status: 'waiting_for_representation',
      retry_after_seconds: 10,
    }, { status: 202 })
  }

  try {
    const outcome = await runEvaluationJob({ db, jobId })
    const durationMs = Date.now() - startedAt
    console.info('[evaluation-orchestration] attempt finished', {
      job_id: jobId,
      status: outcome.status,
      duration_ms: durationMs,
      provider_job_count: 'provider_job_ids' in outcome ? outcome.provider_job_ids?.length || 0 : 0,
    })
    if (
      outcome.status === 'waiting_for_representation'
      || outcome.status === 'waiting_for_provider_capacity'
      || outcome.status === 'waiting_for_provider'
    ) {
      return NextResponse.json({
        job_id: jobId,
        status: outcome.status,
        retry_after_seconds: outcome.retry_after_seconds,
        provider_job_ids: outcome.provider_job_ids || [],
        error: outcome.status === 'waiting_for_representation'
          ? 'Waiting for controlled representation preparation.'
          : outcome.status === 'waiting_for_provider_capacity'
            ? 'Waiting for available Codex worker capacity.'
            : 'Codex reviewer job is queued or running.',
      }, { status: 202 })
    }
    return NextResponse.json({
      job_id: jobId,
      status: outcome.status,
      error: 'error' in outcome ? outcome.error || null : null,
    })
  } catch (error) {
    // runEvaluationJob persists failed parent state itself. Returning the
    // persisted state lets the worker distinguish a terminal evaluation
    // failure from a transient HTTP/runtime interruption.
    const { data: failedJob } = await db
      .from('evaluation_jobs')
      .select('status, error_message')
      .eq('job_id', jobId)
      .maybeSingle()
    if (failedJob?.status === 'failed') {
      console.error('[evaluation-orchestration] attempt failed', {
        job_id: jobId,
        duration_ms: Date.now() - startedAt,
        error: failedJob.error_message || 'Evaluation failed',
      })
      return NextResponse.json({ job_id: jobId, status: 'failed', error: failedJob.error_message || null })
    }
    console.error('[evaluation-orchestration] attempt interrupted', {
      job_id: jobId,
      duration_ms: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'Evaluation attempt interrupted',
    })
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Evaluation attempt interrupted',
      retryable: true,
    }, { status: 503 })
  }
}
