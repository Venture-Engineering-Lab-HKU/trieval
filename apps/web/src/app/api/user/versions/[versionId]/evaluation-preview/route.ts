import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { normalizeEvaluationDepth, normalizeEvaluationMode, normalizeReviewerSelection } from '@/lib/evaluation-agent/persistence'
import { normalizeStandardEvaluationRun } from '@/lib/evaluation-agent/standard-profile'
import { buildEvaluationPreview } from '@/lib/evaluation-agent/job-runner'

export const runtime = 'nodejs'

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const { versionId } = await params
  const body = await request.json().catch(() => ({})) as Record<string, unknown>
  const standardRunBody = body.standard_run && typeof body.standard_run === 'object'
    ? body.standard_run as { document_representation?: unknown }
    : null
  if (standardRunBody?.document_representation === 'provider_native_pdf') {
    return NextResponse.json({ error: 'provider_native_pdf is a legacy representation and cannot be previewed for a new run' }, { status: 400 })
  }
  const db = createServiceRoleClient() || auth.supabase

  const { data: deck, error: deckError } = await auth.supabase
    .from('decks')
    .select('deck_id, team_id, cohort_id, submitted_by_user_id')
    .eq('deck_id', versionId)
    .single()
  if (deckError || !deck) return NextResponse.json({ error: 'Version not found' }, { status: 404 })

  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .single()
  if (!profile?.is_active) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const allowed = await canAccessDeck({
    authRole: normalizeAppRole(profile.role),
    authUserId: auth.user.id,
    submittedByUserId: deck.submitted_by_user_id,
    cohortId: deck.cohort_id,
    db: auth.supabase,
  })
  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const standardRun = normalizeStandardEvaluationRun(body.standard_run)
  try {
    const preview = await buildEvaluationPreview({
      db,
      payload: {
        deckId: versionId,
        teamId: deck.team_id,
        cohortId: deck.cohort_id,
        createdByUserId: auth.user.id,
        mode: normalizeEvaluationMode(body.mode),
        evaluationDepth: normalizeEvaluationDepth(body.evaluation_depth),
        reviewerSelection: normalizeReviewerSelection(body.reviewer_selection),
        requestedJudgeIds: stringArray(body.judge_ids),
        avoidPreviousJudges: false,
        userNotes: typeof body.user_notes === 'string' ? body.user_notes.trim() || null : null,
        evaluationProfileId: typeof body.evaluation_profile_id === 'string' ? body.evaluation_profile_id : null,
        standardRun,
      },
    })
    const signedPages = await Promise.all(preview.pages.map(async (page) => {
      if (!page.image_storage_path) return { ...page, image_url: null, image_storage_path: undefined }
      const { data: signed } = await db.storage.from('evaluation-inputs').createSignedUrl(page.image_storage_path, 600)
      return { ...page, image_url: signed?.signedUrl || null, image_storage_path: undefined }
    }))
    return NextResponse.json({
      preview: {
        ...preview,
        pages: signedPages,
        note: `This is the controlled ${preview.execution_engine || 'Codex'} input. The original PDF or image URL is not sent to the provider.`,
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Controlled representation is not ready:')) {
      const representation = standardRun?.document_representation || 'hybrid_text_plus_images'
      const idempotencyKey = `deck:${versionId}:${representation}:v1`
      const { data: existingJob, error: existingJobError } = await db
        .from('deck_representation_jobs')
        .select('preparation_job_id, status, attempt_count, max_attempts')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()
      if (existingJobError) return NextResponse.json({ error: existingJobError.message }, { status: 500 })
      const retryExhaustedQueuedJob = existingJob
        && existingJob.status === 'queued'
        && Number(existingJob.attempt_count || 0) >= Number(existingJob.max_attempts || 0)
      const retryableJob = existingJob && (
        ['failed', 'cancelled'].includes(existingJob.status)
        || retryExhaustedQueuedJob
      )
      const { data: preparationJob, error: queueError } = existingJob && !retryableJob && ['queued', 'leased', 'running'].includes(existingJob.status)
        ? { data: existingJob, error: null }
        : await db
          .from('deck_representation_jobs')
          .upsert({
            deck_id: versionId,
            requested_by_user_id: auth.user.id,
            representation_id: representation,
            representation_version: '1',
            status: 'queued',
            idempotency_key: idempotencyKey,
            input_reference: { preview: true },
            attempt_count: 0,
            error_message: null,
            artifact_id: null,
            lease_owner: null,
            lease_expires_at: null,
            started_at: null,
            completed_at: null,
            last_heartbeat_at: null,
          }, { onConflict: 'idempotency_key' })
          .select('preparation_job_id, status')
          .single()
      if (queueError || !preparationJob) {
        return NextResponse.json({ error: queueError?.message || 'Could not queue representation preparation' }, { status: 500 })
      }
      return NextResponse.json({
        status: 'preparing',
        preparation_job_id: preparationJob.preparation_job_id,
        representation,
        message: 'The Linux worker is preparing the controlled evaluation input.',
      }, { status: 202 })
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not prepare evaluation preview' }, { status: 422 })
  }
}
