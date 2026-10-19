import type { EvaluationMetric } from '@/lib/types'
import { asOne } from './relations'
import { storedScoreMax } from './score-scale'
import { isJudgeOwnedEvaluationJob } from './report-contract'

export type AdminEvaluationSource = 'agent' | 'legacy'

export type AdminDeckEvaluationSummary = {
  deck_id: string
  source: AdminEvaluationSource
  latest_created_at: string
  average_score: number
  pass_count: number
  evaluation_count: number
  pass_rate: string
  scale_max: number
}

export type LegacyEvaluationRow = {
  overall_score: number
  pass_fail: boolean
  created_at: string
  metrics_config?: EvaluationMetric[] | null
  assignments?: {
    deck_id?: string | null
  } | Array<{
    deck_id?: string | null
  }> | null
}

export type AgentReportRow = {
  deck_id: string
  average_score: number
  pass_count: number
  reviewer_count: number
  created_at: string
  evaluation_jobs?: {
    model_snapshot?: unknown
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
    } | null
  } | Array<{
    model_snapshot?: unknown
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
    } | null
  }> | null
}

function safeNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function resolveScaleMax(metrics?: EvaluationMetric[] | null): number {
  if (!Array.isArray(metrics) || metrics.length === 0) return 10
  return Math.max(...metrics.map((metric) => metric.max_score ?? 10), 10)
}

// Inputs retain database order. Legacy aggregation rounds on every step; the
// first agent row replaces legacy totals regardless of relative timestamps.
export function adminDeckEvaluationSummaries(
  agentReports: AgentReportRow[] | null,
  legacyEvaluations: LegacyEvaluationRow[] | null,
): Map<string, AdminDeckEvaluationSummary> {
  const summaries = new Map<string, AdminDeckEvaluationSummary>()
  const judgeOwnedDeckIds = new Set<string>()
  for (const row of ((legacyEvaluations || []) as LegacyEvaluationRow[])) {
    const assignment = asOne(row.assignments)
    const deckId = assignment?.deck_id
    if (!deckId) continue

    const existing = summaries.get(deckId)
    if (existing?.source === 'agent') continue

    const nextEvaluationCount = (existing?.evaluation_count || 0) + 1
    const nextPassCount = (existing?.pass_count || 0) + (row.pass_fail ? 1 : 0)
    const nextScoreTotal = (existing?.average_score || 0) * (existing?.evaluation_count || 0) + safeNumber(row.overall_score)

    summaries.set(deckId, {
      deck_id: deckId,
      source: 'legacy',
      latest_created_at: existing?.latest_created_at || row.created_at,
      average_score: Number((nextScoreTotal / nextEvaluationCount).toFixed(2)),
      pass_count: nextPassCount,
      evaluation_count: nextEvaluationCount,
      pass_rate: `${nextPassCount}/${nextEvaluationCount}`,
      scale_max: resolveScaleMax(row.metrics_config),
    })
  }

  for (const row of ((agentReports || []) as AgentReportRow[])) {
    if (judgeOwnedDeckIds.has(row.deck_id)) continue
    if (summaries.get(row.deck_id)?.source === 'agent') continue

    const job = asOne(row.evaluation_jobs)
    if (isJudgeOwnedEvaluationJob(row.evaluation_jobs)) {
      judgeOwnedDeckIds.add(row.deck_id)
      summaries.delete(row.deck_id)
      continue
    }
    const reviewerCount = safeNumber(row.reviewer_count)
    const passCount = safeNumber(row.pass_count)

    summaries.set(row.deck_id, {
      deck_id: row.deck_id,
      source: 'agent',
      latest_created_at: row.created_at,
      average_score: Number(safeNumber(row.average_score).toFixed(2)),
      pass_count: passCount,
      evaluation_count: reviewerCount,
      pass_rate: `${passCount}/${reviewerCount || 0}`,
      scale_max: storedScoreMax(job) ?? resolveScaleMax(job?.rubric_snapshot?.metrics),
    })
  }

  return summaries
}
