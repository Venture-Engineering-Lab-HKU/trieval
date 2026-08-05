import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership, getEffectiveCohortSettings } from '@/lib/workspace/cohort-utils'
import { generateDynamicEvaluation } from '@/lib/evaluation/evaluation-generator'
import type { LLMProvider, Judge } from '@/lib/types'
import { DEFAULT_LLM_PROVIDER } from '@/lib/llm/llm-providers'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * POST /api/cohorts/[id]/test-pdf
 *
 * Ephemeral evaluation — accepts a multipart FormData with a PDF file.
 * Parses the PDF server-side using pdf-parse-fork, then runs a dry-run
 * evaluation using the cohort's effective settings.
 *
 * Nothing is written to the database.
 *
 * FormData fields:
 *   file          — PDF binary (required)
 *   llm_provider  — LLMProvider string (optional override)
 *   judge_id      — specific judge UUID (optional)
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params

  if (auth.role === 'admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  // Parse multipart form
  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Expected multipart/form-data with a "file" field' }, { status: 400 })
  }

  const fileField = formData.get('file')
  if (!fileField || typeof fileField === 'string') {
    return NextResponse.json({ error: '"file" field is required (PDF binary)' }, { status: 400 })
  }

  const llm_provider = formData.get('llm_provider') as LLMProvider | null
  const judge_id = formData.get('judge_id') as string | null

  // Extract text from the uploaded PDF using pdf-parse-fork
  let deckText: string
  try {
    const pdfParse = (await import('pdf-parse-fork')).default
    const arrayBuffer = await (fileField as Blob).arrayBuffer()
    const uint8Array = new Uint8Array(arrayBuffer)
    const pdfData = await pdfParse(uint8Array)
    deckText = (pdfData?.text || '').toString().trim()
  } catch (err) {
    console.error('[test-pdf] PDF parse error:', err)
    return NextResponse.json({ error: 'Failed to parse the PDF. Ensure it is a text-based PDF, not a scanned image.' }, { status: 422 })
  }

  if (!deckText || deckText.length < 50) {
    return NextResponse.json(
      { error: 'PDF contains very little extractable text. Please use a text-based PDF (not a scanned image).' },
      { status: 422 }
    )
  }

  try {
    // Resolve cohort settings
    const effective = await getEffectiveCohortSettings(id, auth.supabase)

    const resolvedProvider: LLMProvider =
      (llm_provider as LLMProvider | null) ??
      (effective.default_llm_provider as LLMProvider | null) ??
      DEFAULT_LLM_PROVIDER

    // Resolve rejection reasons from active rubric group
    let rejection_reasons: string[] = []
    if (effective.active_rubric_group_id) {
      const { data: rg } = await auth.supabase
        .from('rubric_groups')
        .select('rejection_reasons')
        .eq('group_id', effective.active_rubric_group_id)
        .maybeSingle()
      const rr = (rg as { rejection_reasons?: unknown } | null)?.rejection_reasons
      rejection_reasons = Array.isArray(rr) ? (rr as string[]) : []
    }

    // Resolve judge
    let judge: Judge | null = null
    if (judge_id) {
      const { data: j } = await auth.supabase
        .from('judges')
        .select('*')
        .eq('judge_id', judge_id)
        .maybeSingle()
      judge = j as Judge | null
    }
    if (!judge) {
      const { data: j } = await auth.supabase
        .from('judges')
        .select('*')
        .order('name', { ascending: true })
        .limit(1)
        .maybeSingle()
      judge = j as Judge | null
    }

    if (!judge) {
      return NextResponse.json({ error: 'No judges available. Create a judge in the system first.' }, { status: 422 })
    }

    // Build settings object for evaluation
    const settingsForEval = {
      evaluation_metrics: effective.evaluation_metrics ?? [],
      evaluation_prompt_template: effective.evaluation_prompt_template ?? '',
      visual_analysis_prompt_template: effective.visual_analysis_prompt_template ?? undefined,
      default_llm_provider: resolvedProvider,
      guidance_prompt: effective.guidance_prompt ?? '',
      rejection_reasons,
    }

    if (!settingsForEval.evaluation_metrics.length) {
      return NextResponse.json({ error: 'No evaluation metrics configured for this cohort' }, { status: 422 })
    }

    if (!settingsForEval.evaluation_prompt_template) {
      return NextResponse.json({ error: 'No evaluation prompt configured for this cohort' }, { status: 422 })
    }

    // Run ephemeral evaluation
    const result = await generateDynamicEvaluation(
      `test_${Date.now()}`,
      judge,
      deckText,
      '',
      resolvedProvider,
      0,
      auth.supabase,
      settingsForEval
    )

    return NextResponse.json({
      score: result.overall_score,
      pass_fail: result.pass_fail,
      criterion_scores: result.criterion_scores,
      feedback_pros: result.feedback_pros.split('. ').filter(Boolean),
      feedback_cons: result.feedback_cons.split('. ').filter(Boolean),
      recommendations: result.feedback_recommendations.split('. ').filter(Boolean),
      reject_reasons: result.rejection_reasons,
      judge_used: judge.name,
      llm_provider_used: resolvedProvider,
      metrics_used: settingsForEval.evaluation_metrics,
    })
  } catch (err) {
    console.error('[POST /api/cohorts/[id]/test-pdf]', err)
    const message = err instanceof Error ? err.message : 'Evaluation failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
