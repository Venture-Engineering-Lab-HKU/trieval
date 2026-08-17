import type { SupabaseClient } from '@supabase/supabase-js'
import type { EvaluationJobStatus, EvaluationStep } from './types'

export const STEP_MESSAGES: Record<EvaluationStep, string> = {
  preparing: 'Preparing your evaluation',
  reading_deck: 'Reading your pitch deck',
  researching: 'Checking market and competitor context',
  reviewing: 'Reviewer panel is scoring your pitch',
  building_report: 'Building your report',
  completed: 'Your report is ready',
  failed: 'Evaluation could not complete',
}

export async function updateJobProgress(input: {
  db: SupabaseClient
  jobId: string
  step: EvaluationStep
  status?: EvaluationJobStatus
  eventStatus?: 'pending' | 'running' | 'completed' | 'failed'
  message?: string
  errorMessage?: string | null
}): Promise<boolean> {
  const status = input.status || 'running'
  const updatePayload: Record<string, unknown> = {
    status,
    current_step: input.step,
    error_message: input.errorMessage || null,
    updated_at: new Date().toISOString(),
  }

  if (status === 'running') {
    const { data: existingJob } = await input.db
      .from('evaluation_jobs')
      .select('started_at')
      .eq('job_id', input.jobId)
      .maybeSingle()

    if (!existingJob?.started_at) {
      updatePayload.started_at = new Date().toISOString()
    }
  }

  if (status === 'completed' || status === 'failed' || status === 'partial') {
    updatePayload.completed_at = new Date().toISOString()
  }

  const { data: updatedJob, error: updateError } = await input.db
    .from('evaluation_jobs')
    .update(updatePayload)
    .eq('job_id', input.jobId)
    .in('status', ['queued', 'running'])
    .select('job_id')
    .maybeSingle()

  if (updateError) throw new Error(`Could not update evaluation progress: ${updateError.message}`)
  if (!updatedJob) return false

  const { error: eventError } = await input.db
    .from('evaluation_job_events')
    .insert({
      job_id: input.jobId,
      step: input.step,
      status: input.eventStatus || (status === 'failed' ? 'failed' : status === 'completed' ? 'completed' : 'running'),
      message: input.message || STEP_MESSAGES[input.step],
    })
  if (eventError) throw new Error(`Could not record evaluation progress: ${eventError.message}`)
  return true
}
