import type { EvaluationResultsReport, RubricView } from './contracts'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'

export const RUBRIC_ORDER = [
  'investor_readiness',
  'evidence_traction',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
]

export function arrayText(value?: string[] | null) {
  return Array.isArray(value) ? value.filter(Boolean) : []
}

export function uniqueText(values: Array<string | null | undefined>, limit = 4) {
  const seen = new Set<string>()
  const output: string[] = []

  for (const value of values) {
    const text = value?.replace(/\s+/g, ' ').trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    output.push(text)
    if (output.length >= limit) break
  }

  return output
}

export function normalizedText(value?: string | null) {
  return value?.replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim().toLowerCase() || ''
}

export function withoutRepeatedContext(items: string[], context: Array<string | null | undefined>) {
  const contextSet = new Set(context.map(normalizedText).filter(Boolean))
  return items.filter((item) => {
    const normalized = normalizedText(item)
    if (!normalized) return false
    if (contextSet.has(normalized)) return false
    return ![...contextSet].some((existing) =>
      existing.length > 30 && (normalized.includes(existing) || existing.includes(normalized))
    )
  })
}

export function splitText(value?: string | null, limit = 4) {
  const text = value?.replace(/\s+/g, ' ').trim()
  if (!text) return []
  const parts = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((item) => item.trim())
    .filter(Boolean)

  return uniqueText(parts.length ? parts : [text], limit)
}

export function firstText(...values: Array<string | null | undefined>) {
  return values.find((value) => value?.trim())?.trim() || null
}

export function compactText(value?: string | null, maxChars = 170) {
  const text = value?.replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > maxChars ? `${text.slice(0, maxChars).trim()}...` : text
}

export function scoreScale(score?: number | null) {
  return typeof score === 'number' && score <= 10 ? 10 : 100
}

export function formatScore(score?: number | null, scale?: number) {
  if (score === null || score === undefined || !Number.isFinite(score)) return '-'
  return scale === 10 ? `${score.toFixed(1)}/10` : score.toFixed(1)
}

export function scorePercent(score?: number | null, scale = 100) {
  if (score === null || score === undefined || !Number.isFinite(score)) return 0
  return Math.min(100, Math.max(0, (score / scale) * 100))
}

export function scoreLabel(score?: number | null) {
  const percent = scorePercent(score, scoreScale(score))
  if (percent >= 70) return 'Promising'
  if (percent >= 55) return 'Borderline'
  return 'Needs proof'
}

export function formatVote(vote?: 'Y' | 'N' | null, fallback?: boolean) {
  if (vote === 'Y') return 'Yes'
  if (vote === 'N') return 'No'
  return fallback ? 'Yes' : 'No'
}

export function humanizeKey(value: string) {
  return value.replace(/_/g, ' ')
}

export function sentenceCase(value: string) {
  const text = humanizeKey(value).trim()
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text
}

export function reviewerName(report: EvaluationResultsReport, index?: number) {
  return report.judge_name || (index !== undefined ? `Reviewer ${index + 1}` : 'Reviewer')
}

export function reportModeLabel(report?: EvaluationResultsReport | null) {
  return getEvaluationReportModeLabel(report?.evaluation_depth || getReportModeFromEvidence(report?.visual_evidence))
}

export function recommendationLabel(value?: string | null) {
  if (!value) return null
  if (value === 'yes') return 'Recommended'
  if (value === 'no') return 'Not recommended'
  return humanizeKey(value)
}

export function sortRubrics<T extends { id: string; name: string }>(rows: T[]) {
  return [...rows].sort((left, right) => {
    const leftIndex = RUBRIC_ORDER.indexOf(left.id)
    const rightIndex = RUBRIC_ORDER.indexOf(right.id)
    const leftRank = leftIndex >= 0 ? leftIndex : 999
    const rightRank = rightIndex >= 0 ? rightIndex : 999
    return leftRank === rightRank ? left.name.localeCompare(right.name) : leftRank - rightRank
  })
}

export function reportRubrics(report: EvaluationResultsReport): RubricView[] {
  const evidence = Array.isArray(report.visual_evidence) ? report.visual_evidence : []

  if (evidence.length > 0) {
    return sortRubrics(evidence.map((row) => {
      const strengths = arrayText(row.strengths)
      const concerns = arrayText(row.concerns)
      const actions = arrayText(row.recommendations)
      return {
        id: row.rubric_id,
        name: row.rubric_name,
        score: row.score ?? null,
        recommendation: row.recommendation ?? null,
        takeaway: firstText(row.judge_specific_take, row.visual_grounding, strengths[0], concerns[0], actions[0]) || 'No summary returned.',
        strengths,
        concerns,
        actions,
        visualGrounding: row.visual_grounding ?? null,
        criterionScores: row.criterion_scores || {},
        criterionReasoning: row.criterion_reasoning || {},
        slideReferences: row.slide_references || [],
      }
    }))
  }

  return sortRubrics(Object.entries(report.criterion_scores || {}).map(([id, score]) => ({
    id,
    name: humanizeKey(id),
    score,
    recommendation: null,
    takeaway: 'Criterion score returned without a rubric narrative.',
    strengths: [],
    concerns: [],
    actions: [],
    visualGrounding: null,
    criterionScores: { [id]: score },
    criterionReasoning: {},
    slideReferences: [],
  })))
}

export function lowestCriterionNotes(rubric: RubricView, limit = 2) {
  const entries = Object.entries(rubric.criterionScores)
    .filter(([, score]) => typeof score === 'number' && Number.isFinite(score))
    .sort(([, left], [, right]) => (left ?? 999) - (right ?? 999))

  return uniqueText(entries.map(([name]) => {
    const reason = rubric.criterionReasoning[name]
    return reason ? `${sentenceCase(name)}: ${reason}` : null
  }), limit)
}

export function highestCriterionNotes(rubric: RubricView, limit = 2) {
  const entries = Object.entries(rubric.criterionScores)
    .filter(([, score]) => typeof score === 'number' && Number.isFinite(score))
    .sort(([, left], [, right]) => (right ?? -1) - (left ?? -1))

  return uniqueText(entries.map(([name]) => {
    const reason = rubric.criterionReasoning[name]
    return reason ? `${sentenceCase(name)}: ${reason}` : null
  }), limit)
}

export function rubricStrengthItems(rubric: RubricView) {
  const explicit = withoutRepeatedContext(rubric.strengths, [rubric.takeaway, rubric.visualGrounding])
  if (explicit.length) return explicit

  const strongCriteria = withoutRepeatedContext(highestCriterionNotes(rubric, 2), [rubric.takeaway, rubric.visualGrounding])
  if (strongCriteria.length) return strongCriteria

  return withoutRepeatedContext(uniqueText([rubric.visualGrounding], 1), [rubric.takeaway])
}

export function rubricConcernItems(rubric: RubricView) {
  if (rubric.concerns.length) return rubric.concerns
  const weakCriteria = lowestCriterionNotes(rubric, 2)
  if (weakCriteria.length) return weakCriteria
  return scorePercent(rubric.score, scoreScale(rubric.score)) < 55
    ? uniqueText([rubric.takeaway === 'No summary returned.' ? null : rubric.takeaway], 1)
    : []
}

export function rubricActionItems(rubric: RubricView) {
  if (rubric.actions.length) return rubric.actions
  const weakCriteria = lowestCriterionNotes(rubric, 2)
  if (weakCriteria.length) {
    return weakCriteria.map((item) => `Improve ${item.charAt(0).toLowerCase()}${item.slice(1)}`)
  }
  return rubricConcernItems(rubric).map((item) => `Address: ${item}`).slice(0, 2)
}

export function reportStrengthItems(report: EvaluationResultsReport) {
  const explicit = splitText(report.feedback_pros)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricStrengths = rubrics.flatMap((rubric) => rubric.strengths)
  if (rubricStrengths.length) return uniqueText(rubricStrengths)

  const positiveTakes = rubrics
    .filter((rubric) => scorePercent(rubric.score, scoreScale(rubric.score)) >= 55)
    .map((rubric) => rubric.takeaway)
  const fallback = uniqueText(positiveTakes, 3)
  if (fallback.length) return fallback

  return report.pass_fail ? splitText(report.comments, 1) : []
}

export function reportConcernItems(report: EvaluationResultsReport) {
  const explicit = splitText(report.feedback_cons)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricConcerns = rubrics.flatMap((rubric) => rubricConcernItems(rubric))
  if (rubricConcerns.length) return uniqueText(rubricConcerns)

  const rejectionReasons = arrayText(report.rejection_reasons)
  if (rejectionReasons.length) return rejectionReasons

  return !report.pass_fail ? splitText(report.comments, 1) : []
}

export function reportActionItems(report: EvaluationResultsReport) {
  const explicit = splitText(report.feedback_recommendations)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricActions = rubrics.flatMap((rubric) => rubricActionItems(rubric))
  if (rubricActions.length) return uniqueText(rubricActions)

  const rejectionActions = arrayText(report.rejection_reasons).map((reason) => `Address: ${reason}`)
  if (rejectionActions.length) return rejectionActions

  return !report.pass_fail && report.comments
    ? [`Address the issue in the judge comment: ${compactText(report.comments, 180) || report.comments}`]
    : []
}
