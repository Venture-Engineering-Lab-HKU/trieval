import { NextRequest, NextResponse } from 'next/server'
import { adminRoles, requireRole } from '@/lib/server-auth'
import { DEFAULT_LLM_PROVIDER, isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { getDefaultSettings, normalizeEvaluationMetrics, type EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric, Judge, LLMProvider } from '@/lib/types'
import { runCalibratedReviewerPanel } from '@/lib/evaluation-agent/calibrated-reviewer'
import { buildEvidencePackage, LAB_JUDGES } from '@/lib/evaluation-agent/lab-fixtures'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

type RequestBody = {
  text?: string
  provider?: string
  judge_count?: number
  judge_ids?: string[]
  metrics?: EvaluationMetric[]
  include_raw?: boolean
}

function routeEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.EVALUATION_LAB_ENABLED === '1'
}

function resolveProvider(value: unknown): LLMProvider {
  return isKnownLLMProvider(value) ? value : DEFAULT_LLM_PROVIDER
}

function buildSettings(body: RequestBody): EffectiveEvaluationSettings {
  const defaults = getDefaultSettings()
  const metrics = Array.isArray(body.metrics) && body.metrics.length > 0
    ? normalizeEvaluationMetrics(body.metrics)
    : defaults.evaluation_metrics

  return {
    evaluation_metrics: metrics,
    evaluation_prompt_template: defaults.evaluation_prompt_template,
    visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
    default_llm_provider: resolveProvider(body.provider),
    guidance_prompt: defaults.guidance_prompt || '',
    rejection_reasons: [],
  }
}

function selectJudges(body: RequestBody): Judge[] {
  const requestedIds = Array.isArray(body.judge_ids) ? new Set(body.judge_ids) : null
  const matched = requestedIds
    ? LAB_JUDGES.filter((judge) => requestedIds.has(judge.judge_id))
    : LAB_JUDGES
  const selected = matched.length > 0 ? matched : LAB_JUDGES
  const count = Number.isFinite(Number(body.judge_count))
    ? Math.max(1, Math.min(Number(body.judge_count), selected.length))
    : Math.min(4, selected.length)

  return selected.slice(0, count)
}

function scoreHealth(values: number[]) {
  if (values.length === 0) {
    return {
      mean: 0,
      min: 0,
      max: 0,
      range: 0,
      pct_ge_7: 0,
      pct_ge_8: 0,
      upper_scale_used: false,
    }
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const max = Math.max(...values)
  const min = Math.min(...values)
  return {
    mean: Number(mean.toFixed(2)),
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    range: Number((max - min).toFixed(2)),
    pct_ge_7: Number((values.filter((value) => value >= 7).length / values.length * 100).toFixed(1)),
    pct_ge_8: Number((values.filter((value) => value >= 8).length / values.length * 100).toFixed(1)),
    upper_scale_used: max >= 8,
  }
}

export async function POST(request: NextRequest) {
  if (!routeEnabled()) {
    return NextResponse.json(
      { error: 'Calibrated evaluation lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  // This runs paid models, so a deployment that turns the lab on
  // (EVALUATION_LAB_ENABLED=1) must not leave it open to anyone on the
  // internet: production requires an admin, like the Gemini PDF lab.
  // Local development stays open for the lab screen.
  if (process.env.NODE_ENV === 'production') {
    const auth = await requireRole(request, adminRoles())
    if ('response' in auth) return auth.response
  }

  const body = await request.json().catch(() => ({})) as RequestBody
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  if (text.length < 80) {
    return NextResponse.json({ error: 'Provide at least 80 characters of deck text.' }, { status: 400 })
  }

  const maxChars = 50000
  const settings = buildSettings(body)
  const judges = selectJudges(body)
  const reports = await runCalibratedReviewerPanel({
    judges,
    evidence: buildEvidencePackage(text.slice(0, maxChars), 'pitch'),
    settings,
  })

  const summaries = reports.map((report) => ({
    judge_id: report.judge.judge_id,
    judge_name: report.judge.name,
    judge_title: report.judge.title,
    overall_score: report.overall_score,
    overall_score_100: Number((report.overall_score * 10).toFixed(1)),
    pass_fail: report.pass_fail,
    criterion_scores: report.criterion_scores,
    criterion_scores_100: Object.fromEntries(
      Object.entries(report.criterion_scores).map(([key, value]) => [key, Number((value * 10).toFixed(1))])
    ),
    criterion_reasoning: report.criterion_reasoning,
    comments: report.comments,
    pros: report.pros,
    cons: report.cons,
    recommendations: report.recommendations,
    calibration: body.include_raw ? report.raw_response : undefined,
  }))
  const overallValues = reports.map((report) => report.overall_score)

  return NextResponse.json({
    ok: true,
    pipeline: 'calibrated_anchor_comparison',
    provider: settings.default_llm_provider,
    judge_count: judges.length,
    text_chars: Math.min(text.length, maxChars),
    score_health: scoreHealth(overallValues),
    reviewers: summaries,
  })
}

export async function GET() {
  if (!routeEnabled()) {
    return NextResponse.json(
      { error: 'Calibrated evaluation lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  return NextResponse.json({
    ok: true,
    endpoint: '/api/dev/calibrated-evaluation',
    method: 'POST',
    example: {
      text: 'Paste extracted pitch deck text here...',
      provider: 'openai-gpt-oss-120b',
      judge_count: 4,
      include_raw: true,
    },
  })
}
