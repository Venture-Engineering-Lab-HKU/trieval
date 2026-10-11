import type { EvaluationResultsRubric } from './contracts'
import type { ReviewerRubricEvaluationRow } from './submission-contracts'

export type ReportReadSurface = 'submission' | 'admin'
export type StoredRubricEvaluation = Omit<ReviewerRubricEvaluationRow, 'reviewer_rubric_evaluation_id'>

// Preserve stored-field precedence, raw fallback, and each surface's historical
// ordering/empty-array/raw-retention policy. This does not rescore old evidence.
function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function firstStringArray(...values: unknown[]): string[] {
  for (const value of values) {
    const items = asStringArray(value)
    if (items.length > 0) return items
  }
  return []
}

function nonEmptyRecord<T extends Record<string, unknown>>(value?: T | null): T | null {
  return value && Object.keys(value).length > 0 ? value : null
}

function asNumberRecord(value: unknown): Record<string, number | null> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'number' || item === null)) as Record<string, number | null>
}

function asStringRecord(value: unknown): Record<string, string> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'string')) as Record<string, string>
}

function asSlideReferences(value: unknown): Array<{ slide_number?: number | string; reason?: string }> | null {
  if (!Array.isArray(value)) return null
  const output: Array<{ slide_number?: number | string; reason?: string }> = []
  for (const item of value) {
    const record = asRecord(item)
    if (!record) continue
    const slideNumber = record.slide_number
    const reason = record.reason
    output.push({
      slide_number: typeof slideNumber === 'string' || typeof slideNumber === 'number' ? slideNumber : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    })
  }
  return output
}

function firstSlideReferences(...values: unknown[]): Array<{ slide_number?: number | string; reason?: string }> | null {
  for (const value of values) {
    const items = asSlideReferences(value)
    if (items?.length) return items
  }
  return null
}

export function directVisualEvidenceFromRawResponse(rawResponse: unknown, surface: ReportReadSurface) {
  const response = asRecord(rawResponse)
  const rows = response?.rows
  if (!Array.isArray(rows) || (surface === 'admin' && rows.length === 0)) return null

  return rows.map((row) => {
    const record = asRecord(row) || {}
    return {
      rubric_id: typeof record.rubric_id === 'string' ? record.rubric_id : 'rubric',
      rubric_name: typeof record.rubric_name === 'string' ? record.rubric_name : 'Rubric',
      score: typeof record.overall_score === 'number' ? record.overall_score : null,
      run_mode: typeof record.run_mode === 'string' ? record.run_mode : null,
      recommendation: typeof record.recommendation === 'string' ? record.recommendation : null,
      strengths: asStringArray(record.strengths),
      concerns: asStringArray(record.concerns),
      recommendations: asStringArray(record.recommendations),
      visual_grounding: typeof record.overall_visual_grounding === 'string' ? record.overall_visual_grounding : null,
      judge_specific_take: typeof record.judge_specific_take === 'string' ? record.judge_specific_take : null,
      criterion_scores: asNumberRecord(record.scores),
      criterion_reasoning: asStringRecord(record.criterion_reasoning),
      slide_references: asSlideReferences(record.slide_references),
      repaired_json: Boolean(record.repaired_json),
      error: typeof record.error === 'string' ? record.error : null,
      ...(surface === 'admin' ? { raw_response: record } : {}),
    }
  })
}

export function visualEvidenceFromRubricRows(
  rows: StoredRubricEvaluation[] | null | undefined,
  surface: ReportReadSurface,
): EvaluationResultsRubric[] | null {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const orderedRows = surface === 'submission'
    ? [...rows].sort((left, right) => left.rubric_name.localeCompare(right.rubric_name))
    : rows
  return orderedRows.map((row) => {
    const raw = asRecord(row.raw_response) || {}
    return {
      rubric_id: row.rubric_id,
      rubric_name: row.rubric_name,
      score: row.overall_score ?? (typeof raw.overall_score === 'number' ? raw.overall_score : null),
      run_mode: row.run_mode ?? (typeof raw.run_mode === 'string' ? raw.run_mode : null),
      recommendation: row.recommendation ?? (typeof raw.recommendation === 'string' ? raw.recommendation : null),
      strengths: firstStringArray(row.strengths, raw.strengths),
      concerns: firstStringArray(row.concerns, raw.concerns),
      recommendations: firstStringArray(row.recommendations, raw.recommendations),
      visual_grounding: row.visual_grounding ?? (typeof raw.overall_visual_grounding === 'string' ? raw.overall_visual_grounding : null),
      judge_specific_take: row.judge_specific_take ?? (typeof raw.judge_specific_take === 'string' ? raw.judge_specific_take : null),
      criterion_scores: nonEmptyRecord(row.criterion_scores) || asNumberRecord(raw.scores),
      criterion_reasoning: nonEmptyRecord(row.criterion_reasoning) || asStringRecord(raw.criterion_reasoning),
      slide_references: firstSlideReferences(row.slide_references, raw.slide_references),
      repaired_json: Boolean(row.repaired_json || raw.repaired_json),
      error: row.error ?? (typeof raw.error === 'string' ? raw.error : null),
      raw_response: row.raw_response ?? null,
    }
  })
}

export function reportVisualEvidence(rows: StoredRubricEvaluation[] | null | undefined, rawResponse: unknown, surface: ReportReadSurface) {
  return visualEvidenceFromRubricRows(rows, surface) || directVisualEvidenceFromRawResponse(rawResponse, surface)
}
