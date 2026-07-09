export type EvaluationReportMode = 'fast' | 'detailed'

export function normalizeEvaluationReportMode(value?: string | null): EvaluationReportMode | null {
  if (value === 'detailed' || value === 'full') return 'detailed'
  if (value === 'fast') return 'fast'
  return null
}

export function getEvaluationReportModeLabel(value?: string | null): string {
  return normalizeEvaluationReportMode(value) === 'detailed' ? 'Detailed report' : 'Fast report'
}

export function getReportModeFromEvidence(
  evidence?: Array<{ run_mode?: string | null }> | null
): EvaluationReportMode | null {
  return normalizeEvaluationReportMode(evidence?.find((row) => row.run_mode)?.run_mode)
}

