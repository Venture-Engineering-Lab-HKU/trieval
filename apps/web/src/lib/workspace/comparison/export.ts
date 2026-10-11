import type { ComparisonGroupSummary } from '@/lib/workspace/comparison-groups'
import { asOne as asSingle } from '@/lib/evaluation/reports/relations'
import { csvTable } from '@/lib/exports/csv'

export type EvaluationExportRow = {
  evaluation_id: string
  created_at: string
  llm_model?: string | null
  overall_score?: number | null
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, unknown> | null
  metrics_config?: MetricConfigItem[] | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  comments?: string | null
  rejection_reasons?: string[] | null
  assignments?: {
    assignment_id?: string
    panel_name?: string
    judge_id?: string
    judges?: { judge_id?: string; name?: string } | { judge_id?: string; name?: string }[]
    decks?: {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    } | {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    }[]
  } | {
    assignment_id?: string
    panel_name?: string
    judge_id?: string
    judges?: { judge_id?: string; name?: string } | { judge_id?: string; name?: string }[]
    decks?: {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    } | {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    }[]
  }[]
}

type MetricConfigItem = {
  id?: unknown
  min_score?: unknown
  max_score?: unknown
  weight?: unknown
}

// Preserve the existing export column, but do not assume every legacy result
// is 0–10. Conversion requires a declared, uniform zero-based weighted scale.
export function legacyScore100(score: unknown, metrics: unknown): number | '' {
  if (typeof score !== 'number' || !Number.isFinite(score) || !Array.isArray(metrics) || !metrics.length) return ''
  const rows = metrics as MetricConfigItem[]
  if (!rows.every(row => row && row.min_score === 0 && typeof row.max_score === 'number' &&
    Number.isFinite(row.max_score) && row.max_score > 0 && row.max_score <= 100 &&
    typeof row.weight === 'number' && Number.isFinite(row.weight) && row.weight >= 0)) return ''
  const maximum = rows[0].max_score as number
  if (rows.some(row => row.max_score !== maximum) || Math.abs(rows.reduce((sum,row) => sum + (row.weight as number),0)-100)>0.000001 || score<0 || score>maximum) return ''
  return Number((score / maximum * 100).toFixed(1))
}

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  return csvTable(headers, rows.map(row => headers.map(header => row[header])))
}

function scoreFrom(criteria: Record<string, unknown> | null | undefined, key: string): number | '' {
  if (!criteria || typeof criteria !== 'object') return ''
  const raw = criteria[key]
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(parsed) ? parsed : ''
}

export function comparisonSummaryCsv(summary: ComparisonGroupSummary) {
  const headers = [
    'rank',
    'team_name',
    'deck_id',
    'version',
    'status',
    'evaluations_count',
    'average_score',
    'pass_votes',
    'fail_votes',
    'pass_rate',
    'created_at',
  ]

  const rows = summary.decks.map((deck) => ({
    rank: deck.rank || '',
    team_name: deck.team_name,
    deck_id: deck.deck_id,
    version: deck.version,
    status: deck.status,
    evaluations_count: deck.evaluations_count,
    average_score: deck.average_score ?? '',
    pass_votes: deck.pass_votes,
    fail_votes: deck.fail_votes,
    pass_rate: deck.pass_rate,
    created_at: deck.created_at,
  }))

  const csv = toCsv(headers, rows)
  return csv
}

// Historical contract: detailed export reads legacy evaluations only. Dynamic
// headers, score coercion, vote fallback and raw JSON must stay byte-compatible.
export function comparisonDetailedCsv(summary: ComparisonGroupSummary, data: EvaluationExportRow[] | null) {
  const rawRows = (data || []) as EvaluationExportRow[]
  const criterionIds = new Set<string>()
  const allRejectionReasons = new Set<string>()

  for (const row of rawRows) {
    const metricsConfig = Array.isArray(row.metrics_config) ? row.metrics_config : []
    for (const metric of metricsConfig) {
      if (metric && typeof metric.id === 'string' && metric.id.trim()) {
        criterionIds.add(metric.id.trim())
      }
    }
    const criterionScores =
      row.criterion_scores && typeof row.criterion_scores === 'object'
        ? row.criterion_scores
        : {}
    for (const key of Object.keys(criterionScores)) {
      if (key.trim()) criterionIds.add(key.trim())
    }
    const reasons = Array.isArray(row.rejection_reasons) ? row.rejection_reasons : []
    for (const reason of reasons) {
      if (typeof reason === 'string' && reason.trim()) allRejectionReasons.add(reason.trim())
    }
  }

  const sortedCriterionIds = Array.from(criterionIds).sort((a, b) => a.localeCompare(b))
  const criterionHeaders = sortedCriterionIds.map((criterionId) => `score_${criterionId}`)
  const sortedRejectionReasons = Array.from(allRejectionReasons).sort((a, b) => a.localeCompare(b))

  const detailedRows = rawRows.map((row) => {
    const assignment = asSingle(row.assignments)
    const deck = asSingle(assignment?.decks)
    const team = asSingle(deck?.teams)
    const judge = asSingle(assignment?.judges)
    const vote = row.recommend_vote || (row.pass_fail ? 'Y' : 'N')
    const criterionScores =
      row.criterion_scores && typeof row.criterion_scores === 'object'
        ? row.criterion_scores
        : {}
    const rowReasons = new Set(Array.isArray(row.rejection_reasons) ? row.rejection_reasons : [])

    const dynamicScores = Object.fromEntries(
      sortedCriterionIds.map((criterionId) => [
        `score_${criterionId}`,
        scoreFrom(criterionScores, criterionId),
      ])
    )

    const dynamicRejectionReasons = Object.fromEntries(
      sortedRejectionReasons.map((reason) => [`rejection_reason:${reason}`, rowReasons.has(reason) ? 1 : ''])
    )

    return {
      evaluation_id: row.evaluation_id,
      created_at: row.created_at,
      group_id: summary.group.group_id,
      group_name: summary.group.name,
      group_track: summary.group.track,
      deck_id: deck?.deck_id || '',
      deck_version: deck?.version || '',
      deck_status: deck?.status || '',
      team_id: deck?.team_id || '',
      team_name: team?.team_name || 'Unknown Team',
      team_track: team?.track || 'General',
      assignment_id: assignment?.assignment_id || '',
      panel_name: assignment?.panel_name || '',
      judge_id: assignment?.judge_id || '',
      judge_name: judge?.name || '',
      llm_model: row.llm_model || summary.group.llm_provider,
      overall_score: Number(row.overall_score || 0),
      total_score_100: legacyScore100(row.overall_score, row.metrics_config),
      pass_fail: row.pass_fail ? 'Approve' : 'Reject',
      recommend_vote: vote,
      comments: row.comments || '',
      feedback_pros: row.feedback_pros || '',
      feedback_cons: row.feedback_cons || '',
      feedback_recommendations: row.feedback_recommendations || '',
      ...dynamicScores,
      ...dynamicRejectionReasons,
      criterion_scores_json: JSON.stringify(criterionScores),
    }
  })

  const baseHeaders = [
    'evaluation_id',
    'created_at',
    'group_id',
    'group_name',
    'group_track',
    'deck_id',
    'deck_version',
    'deck_status',
    'team_id',
    'team_name',
    'team_track',
    'assignment_id',
    'panel_name',
    'judge_id',
    'judge_name',
    'llm_model',
    'overall_score',
    'total_score_100',
    'pass_fail',
    'recommend_vote',
    'comments',
    'feedback_pros',
    'feedback_cons',
    'feedback_recommendations',
  ]
  const headers = [
    ...baseHeaders,
    ...criterionHeaders,
    ...sortedRejectionReasons.map(reason => `rejection_reason:${reason}`),
    'criterion_scores_json',
  ]

  const csv = toCsv(headers, detailedRows as Array<Record<string, unknown>>)

  return csv
}
