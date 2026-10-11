import type { EvaluationMetric } from '@/lib/types'
import type { EvaluationReport } from './contracts'
import { RUBRIC_ORDER } from './results-view'

export function formatScore(score?: number | null) {
  return score === null || score === undefined ? '-' : score.toFixed(1)
}

export function getReportReviewer(report: EvaluationReport) {
  if (report.judge_name) return report.judge_name
  if (report.assignment_type === 'human') return 'Human reviewer'
  if (report.assignment_type === 'ai') return 'AI evaluator'
  return 'Evaluator'
}

export function getCriterionRows(
  scores?: Record<string, number> | null,
  metrics?: EvaluationMetric[] | null,
  sort: 'score' | 'order' = 'score'
) {
  const metricById = new Map((metrics || []).map((metric) => [metric.id, metric]))
  const rows = Object.entries(scores || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .map(([id, value]) => {
      const metric = metricById.get(id)
      return {
        id,
        label: metric?.name || id.replace(/_/g, ' '),
        value,
        order: metric?.order ?? 999,
        maxScore: metric?.max_score ?? Math.max(10, value),
      }
    })

  return rows.sort((a, b) => sort === 'order' ? a.order - b.order : b.value - a.value)
}

export function formatCriterionName(id: string) {
  return id.replace(/_/g, ' ')
}

export function sortVisualEvidence<T extends { rubric_id: string; rubric_name: string }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftIndex = RUBRIC_ORDER.indexOf(left.rubric_id)
    const rightIndex = RUBRIC_ORDER.indexOf(right.rubric_id)
    const leftRank = leftIndex >= 0 ? leftIndex : 999
    const rightRank = rightIndex >= 0 ? rightIndex : 999
    return leftRank === rightRank
      ? left.rubric_name.localeCompare(right.rubric_name)
      : leftRank - rightRank
  })
}

export function hasGeminiRows(report?: EvaluationReport | null) {
  return Boolean(report?.visual_evidence?.length)
}

export { reportModeLabel } from './results-view'

export function listText(items?: string[] | null, fallback?: string | null) {
  const values = Array.isArray(items) ? items.filter(Boolean) : []
  if (values.length > 0) return values.join(' ')
  return fallback || null
}

export function compactText(value?: string | null, maxSentences = 2, maxChars = 260) {
  const text = value?.trim().replace(/\s+/g, ' ')
  if (!text) return text

  const sentences = text.match(/[^.!?]+[.!?]+/g)
  const compact = sentences?.length
    ? sentences.slice(0, maxSentences).join(' ').trim()
    : text

  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, maxChars).trim()}...`
}
