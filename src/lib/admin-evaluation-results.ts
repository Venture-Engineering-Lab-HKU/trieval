import type { SupabaseClient } from '@supabase/supabase-js'
import type { EvaluationMetric } from '@/lib/types'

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

type LegacyEvaluationRow = {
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

type AgentReportRow = {
  deck_id: string
  average_score: number
  pass_count: number
  reviewer_count: number
  created_at: string
  evaluation_jobs?: {
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
    } | null
  } | Array<{
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
    } | null
  }> | null
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function safeNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function resolveScaleMax(metrics?: EvaluationMetric[] | null): number {
  if (!Array.isArray(metrics) || metrics.length === 0) return 10
  return Math.max(...metrics.map((metric) => metric.max_score ?? 10), 10)
}

export async function fetchAdminDeckEvaluationSummaries(
  db: SupabaseClient,
  deckIds: string[]
): Promise<Map<string, AdminDeckEvaluationSummary>> {
  const uniqueDeckIds = Array.from(new Set(deckIds.filter(Boolean)))
  const summaries = new Map<string, AdminDeckEvaluationSummary>()
  if (uniqueDeckIds.length === 0) return summaries

  const [{ data: agentReports }, { data: legacyEvaluations }] = await Promise.all([
    db
      .from('evaluation_reports')
      .select(`
        deck_id,
        average_score,
        pass_count,
        reviewer_count,
        created_at,
        evaluation_jobs (
          rubric_snapshot
        )
      `)
      .in('deck_id', uniqueDeckIds)
      .order('created_at', { ascending: false }),
    db
      .from('evaluations')
      .select(`
        overall_score,
        pass_fail,
        created_at,
        metrics_config,
        assignments!inner (
          deck_id
        )
      `)
      .in('assignments.deck_id', uniqueDeckIds)
      .order('created_at', { ascending: false }),
  ])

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
    if (summaries.get(row.deck_id)?.source === 'agent') continue

    const job = asOne(row.evaluation_jobs)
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
      scale_max: resolveScaleMax(job?.rubric_snapshot?.metrics),
    })
  }

  return summaries
}
