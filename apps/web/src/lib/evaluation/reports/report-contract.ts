import { asOne } from './relations'

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

export function isJudgeOwnedModelSnapshot(value: unknown): boolean {
  const snapshot = asRecord(value)
  return snapshot.aggregation === 'none' ||
    String(snapshot.report_contract_version || '').startsWith('judge-owned-pitch-report-')
}

export function isJudgeOwnedEvaluationJob(value: unknown): boolean {
  const job = asOne(value as Record<string, unknown> | Array<Record<string, unknown>> | null | undefined)
  return isJudgeOwnedModelSnapshot(job?.model_snapshot)
}

export function isJudgeOwnedReportPayload(value: unknown): boolean {
  const report = asRecord(value)
  const raw = asRecord(report.raw_response)
  return raw.pipeline === 'judge_owned_shared_evidence' ||
    String(raw.report_contract_version || '').startsWith('judge-owned-pitch-report-')
}

/**
 * The current database schema still requires reviewer-level aggregate fields.
 * They are compatibility metadata for judge-owned reports, not product output.
 */
export function withoutJudgeOwnedReviewerAggregates<T>(value: T): T | Omit<Record<string, unknown>, 'overall_score' | 'pass_fail' | 'recommend_vote'> {
  if (!isJudgeOwnedReportPayload(value)) return value
  const safe = { ...asRecord(value) }
  delete safe.overall_score
  delete safe.pass_fail
  delete safe.recommend_vote
  return safe
}

export function withoutAggregateReportFields(value: unknown): Record<string, unknown> {
  const safe = { ...asRecord(value) }
  for (const key of [
    'average_score',
    'pass_count',
    'pass_rate',
    'decision',
    'criteria_averages',
    'strengths',
    'concerns',
    'recommendations',
  ]) {
    delete safe[key]
  }
  return safe
}

