import type { EvaluationMetric } from '@/lib/types'
import type { EvaluationReportSummary, ReviewerEvaluationResult } from './types'

function uniqueTop(items: string[], limit = 5): string[] {
  const seen = new Set<string>()
  const output: string[] = []

  for (const item of items) {
    const normalized = item.trim()
    if (!normalized || seen.has(normalized.toLowerCase())) continue
    seen.add(normalized.toLowerCase())
    output.push(normalized)
    if (output.length >= limit) break
  }

  return output
}

export function aggregateReviewerReports(input: {
  reviewerEvaluations: ReviewerEvaluationResult[]
  metrics: EvaluationMetric[]
}): EvaluationReportSummary {
  const reviewerCount = input.reviewerEvaluations.length || 1
  const averageScore = input.reviewerEvaluations.reduce((sum, report) => sum + report.overall_score, 0) / reviewerCount
  const passCount = input.reviewerEvaluations.filter((report) => report.pass_fail).length
  const criteriaAverages: Record<string, number> = {}

  for (const metric of input.metrics) {
    const total = input.reviewerEvaluations.reduce(
      (sum, report) => sum + Number(report.criterion_scores[metric.id] || 0),
      0
    )
    criteriaAverages[metric.id] = Number((total / reviewerCount).toFixed(2))
  }

  return {
    average_score: Number(averageScore.toFixed(2)),
    pass_count: passCount,
    reviewer_count: input.reviewerEvaluations.length,
    pass_rate: Number(((passCount / reviewerCount) * 100).toFixed(0)),
    decision: passCount > input.reviewerEvaluations.length / 2 ? 'recommended' : 'not_recommended',
    criteria_averages: criteriaAverages,
    strengths: uniqueTop(input.reviewerEvaluations.flatMap((report) => report.pros)),
    concerns: uniqueTop(input.reviewerEvaluations.flatMap((report) => report.cons)),
    recommendations: uniqueTop(input.reviewerEvaluations.flatMap((report) => report.recommendations)),
  }
}
