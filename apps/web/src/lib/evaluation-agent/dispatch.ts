import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { markEvaluationQueued, processEvaluationQueue } from './queue'

/**
 * Starts a scoring-queue worker run after the response is sent, so a queued
 * deck starts at once instead of waiting for the next minute's cron wake-up.
 * The run is not the durable part: the job is already saved as 'queued', and
 * if this function is killed the queue's recovery and pg_cron finish the work.
 */
export function kickEvaluationQueue(db: SupabaseClient) {
  after(async () => {
    try {
      await processEvaluationQueue({ db })
    } catch (error) {
      console.error('[evaluation-queue] Worker run failed:', error)
    }
  })
}

/**
 * Shows a newly created job as waiting and starts a worker run. A failure to
 * mark it is logged, not raised: the job is saved and the queue still runs it.
 */
export async function queueEvaluation(db: SupabaseClient, input: { jobId: string; deckId: string }) {
  try {
    await markEvaluationQueued(db, input)
  } catch (error) {
    console.error('[evaluation-queue] Could not mark the job as waiting:', error)
  }
  kickEvaluationQueue(db)
}
