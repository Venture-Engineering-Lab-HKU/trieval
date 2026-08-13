import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { formatVersionName } from '@/lib/versions/version-format'
import { normalizeAppRole } from '@/lib/auth'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const auth = await requireAuth(request)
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
        cohort_id,
        created_by_user_id,
        mode,
        evaluation_depth,
        status,
        current_step,
        selected_judge_ids,
        avoid_previous_judges,
        evaluation_profile_id,
        evaluation_profile_snapshot,
        user_notes,
        error_message,
        created_at,
        started_at,
        completed_at
      `)
      .eq('job_id', jobId)
      .single()

    if (jobError || !job) {
      return NextResponse.json({ error: 'Evaluation job not found' }, { status: 404 })
    }

    const { data: deck } = await db
      .from('decks')
      .select('deck_id, branch_name, branch_order, submitted_by_user_id, cohort_id')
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

    const bundleDb = createServiceRoleClient() || db
    const { data: inputBundle } = await bundleDb
      .from('evaluation_input_bundles')
      .select('*')
      .eq('evaluation_job_id', jobId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    let inputInspector: Record<string, unknown> | null = null
    if (inputBundle) {
      const signedStorageUrl = async (storagePath: string | null) => {
        if (!storagePath) return null
        const { data: signed } = await bundleDb.storage.from('evaluation-inputs').createSignedUrl(storagePath, 600)
        return signed?.signedUrl || null
      }
      const { data: pages } = await bundleDb
        .from('deck_representation_pages')
        .select('page_number, text, text_sha256, image_storage_path, image_sha256, image_width, image_height, ocr_markdown, ocr_raw_storage_path, ocr_metadata')
        .eq('artifact_id', inputBundle.artifact_id)
        .order('page_number', { ascending: true })
      const signedPages = await Promise.all((pages || []).map(async (page) => {
        return {
          ...page,
          image_url: await signedStorageUrl(page.image_storage_path),
          ocr_raw_url: await signedStorageUrl(page.ocr_raw_storage_path),
        }
      }))
      inputInspector = {
        ...inputBundle,
        prompt_url: await signedStorageUrl(inputBundle.prompt_storage_path),
        schema_url: await signedStorageUrl(inputBundle.schema_storage_path),
        manifest_url: await signedStorageUrl(inputBundle.manifest_storage_path),
        pages: signedPages,
      }
    }

    return NextResponse.json({
      job: {
        job_id: job.job_id,
        deck_id: job.deck_id,
        status: job.status,
        evaluation_depth: job.evaluation_depth || 'fast',
        evaluation_profile_id: job.evaluation_profile_id,
        standard_run: (job.evaluation_profile_snapshot as { standard_run?: unknown } | null)?.standard_run || null,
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
      input_bundle: inputInspector,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load evaluation job' }, { status: 500 })
  }
}
