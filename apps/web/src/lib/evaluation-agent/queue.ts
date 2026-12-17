import type { SupabaseClient } from '@supabase/supabase-js'
import { getSafeErrorMessage } from './errors'
import { runEvaluationJob } from './job-runner'
import { EVALUATION_QUEUE_CONFIG } from './scoring-config'

/**
 * The scoring queue (migration 54). An evaluation job is created with status
 * 'queued'; a worker run claims ready jobs (never more than maxRunning at once
 * across all servers), runs them, retries failed tries after a delay, and
 * re-queues tries whose function was killed. Workers start right after a deck
 * is queued (see dispatch.ts) and from pg_cron every minute while work waits.
 */

export type QueueTryOutcome = 'completed' | 'retrying' | 'failed'

export type QueueRunSummary = {
  recovered: number
  started: number
  completed: number
  retrying: number
  failed: number
}

export type RunQueuedJob = (input: { db: SupabaseClient; jobId: string }) => Promise<void>

type ClaimedJob = { job_id: string; attempts: number }

const config = EVALUATION_QUEUE_CONFIG

/** Runs one claimed try. Every try clears what an earlier try left behind. */
const runClaimedJob: RunQueuedJob = ({ db, jobId }) =>
  runEvaluationJob({ db, jobId, claimed: true, resetArtifacts: true })

export const QUEUE_WAITING_MESSAGE = 'Waiting for a free slot in the scoring queue'

/**
 * Marks a newly created job as waiting: its deck shows as evaluating (so the
 * deck is not queued twice) and the progress view says it is waiting.
 */
export async function markEvaluationQueued(db: SupabaseClient, input: { jobId: string; deckId: string }) {
  const { error: deckError } = await db.from('decks').update({ status: 'evaluating' }).eq('deck_id', input.deckId)
  if (deckError) throw new Error('Unable to mark the version as queued')
  const { error: eventError } = await db.from('evaluation_job_events').insert({
    job_id: input.jobId,
    step: 'preparing',
    status: 'pending',
    message: QUEUE_WAITING_MESSAGE,
  })
  if (eventError) throw new Error('Unable to record the queued evaluation')
}

/**
 * Puts a failed job back in the queue for a person's retry, with a fresh set
 * of tries. Conditional on the job still being failed, so two retries cannot
 * both queue it. Returns false when the job was not failed any more.
 */
export async function requeueFailedEvaluationJob(db: SupabaseClient, jobId: string): Promise<boolean> {
  const now = new Date().toISOString()
  const { data, error } = await db.from('evaluation_jobs')
    .update({
      status: 'queued',
      current_step: 'preparing',
      attempts: 0,
      next_attempt_at: now,
      error_message: null,
      completed_at: null,
      updated_at: now,
    })
    .eq('job_id', jobId)
    .eq('status', 'failed')
    .select('job_id, deck_id')
    .maybeSingle()
  if (error) throw new Error('Unable to queue the evaluation retry')
  if (!data?.job_id) return false
  await markEvaluationQueued(db, { jobId, deckId: data.deck_id })
  return true
}

/**
 * Whether a failed try could succeed if run again. Errors that say so
 * (QuestionPanelError.retryable) are trusted; a client error (4xx other than
 * 429) cannot change; anything else (network, provider, database) is retried.
 */
export function isRetryableFailure(error: unknown): boolean {
  if (error && typeof error === 'object') {
    const retryable = (error as { retryable?: unknown }).retryable
    if (typeof retryable === 'boolean') return retryable
    const statusCode = (error as { statusCode?: unknown }).statusCode
    if (typeof statusCode === 'number') return statusCode >= 500 || statusCode === 429
  }
  return true
}

/** Seconds to wait before the try after try number `attempt` (1-based). */
export function retryDelaySeconds(attempt: number): number {
  const delays = config.retryDelaysSeconds
  return delays[Math.min(Math.max(attempt, 1), delays.length) - 1] ?? 60
}

function waitText(seconds: number) {
  if (seconds < 90) return 'about a minute'
  return `about ${Math.round(seconds / 60)} minutes`
}

/**
 * After a failed try, queue the job again or leave it failed. The runner has
 * already marked the job and its deck failed and saved a safe error message.
 */
export async function afterFailedTry(
  db: SupabaseClient,
  job: ClaimedJob,
  error: unknown,
  now: () => number = Date.now
): Promise<QueueTryOutcome> {
  const message = getSafeErrorMessage(error)
  if (!isRetryableFailure(error) || job.attempts >= config.maxAttempts) {
    await db.from('evaluation_jobs').update({ last_error: message }).eq('job_id', job.job_id)
    return 'failed'
  }

  const delay = retryDelaySeconds(job.attempts)
  const { data, error: updateError } = await db.from('evaluation_jobs')
    .update({
      status: 'queued',
      current_step: 'preparing',
      next_attempt_at: new Date(now() + delay * 1000).toISOString(),
      last_error: message,
      error_message: null,
      completed_at: null,
      updated_at: new Date(now()).toISOString(),
    })
    .eq('job_id', job.job_id)
    .in('status', ['failed', 'running'])
    .eq('attempts', job.attempts)
    .select('job_id, deck_id')
    .maybeSingle()
  // Not re-queued: the stale-job recovery picks it up if it is still running.
  if (updateError || !data?.job_id) return 'failed'

  await db.from('decks').update({ status: 'evaluating' }).eq('deck_id', data.deck_id)
  await db.from('evaluation_job_events').insert({
    job_id: job.job_id,
    step: 'preparing',
    status: 'pending',
    message: `Try ${job.attempts} of ${config.maxAttempts} failed (${message.slice(0, 200)}). Trying again in ${waitText(delay)}.`,
  })
  return 'retrying'
}

async function runOneTry(db: SupabaseClient, job: ClaimedJob, runJob: RunQueuedJob, now: () => number): Promise<QueueTryOutcome> {
  try {
    await runJob({ db, jobId: job.job_id })
    return 'completed'
  } catch (error) {
    try {
      return await afterFailedTry(db, job, error, now)
    } catch (recordError) {
      console.error('[evaluation-queue] Could not record a failed try:', recordError)
      return 'failed'
    }
  }
}

/** Re-queues (or fails) running jobs that stopped making progress. */
export async function recoverStaleJobs(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.rpc('evaluation_queue_recover', {
    p_stale_after_seconds: config.staleAfterMinutes * 60,
    p_max_attempts: config.maxAttempts,
    p_retry_delay_seconds: retryDelaySeconds(1),
  })
  if (error) throw new Error(`Unable to recover stopped evaluations: ${error.message}`)
  return Array.isArray(data) ? data.length : 0
}

async function claimJobs(db: SupabaseClient, limit: number): Promise<ClaimedJob[]> {
  const { data, error } = await db.rpc('evaluation_queue_claim', {
    p_max_running: config.maxRunning,
    p_limit: limit,
  })
  if (error) throw new Error(`Unable to claim queued evaluations: ${error.message}`)
  return Array.isArray(data) ? data as ClaimedJob[] : []
}

/**
 * One worker run: recover stopped jobs, then keep up to maxRunning jobs going
 * (fewer if other workers already run some), starting new ones only during the
 * first startNewForSeconds, and wait for every started job to end.
 */
export async function processEvaluationQueue(input: {
  db: SupabaseClient
  runJob?: RunQueuedJob
  now?: () => number
}): Promise<QueueRunSummary> {
  const { db } = input
  const runJob = input.runJob ?? runClaimedJob
  const now = input.now ?? Date.now
  const startedAt = now()
  const summary: QueueRunSummary = { recovered: 0, started: 0, completed: 0, retrying: 0, failed: 0 }

  try {
    summary.recovered = await recoverStaleJobs(db)
  } catch (error) {
    console.error('[evaluation-queue]', error)
  }

  const active = new Set<Promise<void>>()
  const startMore = async (): Promise<void> => {
    if (now() - startedAt > config.startNewForSeconds * 1000) return
    const free = config.maxRunning - active.size
    if (free <= 0) return
    let claimed: ClaimedJob[]
    try {
      claimed = await claimJobs(db, free)
    } catch (error) {
      console.error('[evaluation-queue]', error)
      return
    }
    for (const job of claimed) {
      summary.started += 1
      const task: Promise<void> = runOneTry(db, job, runJob, now)
        .then((outcome) => { summary[outcome] += 1 })
        .finally(() => { active.delete(task) })
        .then(startMore)
      active.add(task)
    }
  }

  await startMore()
  while (active.size > 0) await Promise.race(active)

  const { error: groupError } = await db.rpc('evaluation_queue_finish_groups')
  if (groupError) console.error('[evaluation-queue] Unable to close finished comparison runs:', groupError.message)
  return summary
}
