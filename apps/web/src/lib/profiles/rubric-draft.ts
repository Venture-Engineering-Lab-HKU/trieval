import type { EvaluationMetric } from '@/lib/types'

// Shared unsaved-rubric helpers. Save validators remain surface-specific.
export function orderedMetrics(metrics: EvaluationMetric[]) {
  return [...metrics].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
}

export function metricWeightTotal(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

export function scoreNumber(value: string, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function listToLines(items?: string[]) {
  return Array.isArray(items) ? items.join('\n') : ''
}

export function linesToList(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function normalizeMetricOrder(metrics: EvaluationMetric[]) {
  return metrics.map((metric, index) => ({ ...metric, order: index + 1 }))
}
