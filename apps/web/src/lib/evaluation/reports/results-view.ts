import type { EvaluationResultsReport, RubricView } from './contracts'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import { pitchImprovementGuidance, type PitchImprovementFocus } from './pitch-improvement-guidance'

export const RUBRIC_ORDER = [
  'investor_readiness',
  'evidence_traction',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
  // Rubric parts of the Jev question panel (scoring-config.ts, 'jev-questions').
  'novelty',
  'market',
  'solution',
  'team',
]

export type PitchImprovementPriority = 'High' | 'Medium' | 'Low'

export type PitchImprovement = {
  id: string
  categoryId: string
  categoryName: string
  action: string
  reason: string | null
  focus: PitchImprovementFocus | null
  nextStep: string | null
  priority: PitchImprovementPriority
  slideReferences: Array<{ slide_number?: number | string; reason?: string }>
}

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

function recommendationParts(action: string, fallbackReason?: string | null) {
  const text = action.replace(/\s+/g, ' ').trim()
  const separator = text.indexOf(': ')
  if (separator > 0 && separator < text.length - 2) {
    return {
      action: text.slice(0, separator).trim(),
      reason: text.slice(separator + 2).trim(),
    }
  }

  const reason = fallbackReason?.replace(/\s+/g, ' ').trim() || null
  return {
    action: text,
    reason: reason && !normalizedText(text).includes(normalizedText(reason)) ? reason : null,
  }
}

// Thresholds sit at the anchor level 1 and level 2 criterion positions of the
// v6 scale (4 and 6). They also bucket v5 positions (3.25 and 5.5) the same way.
const WEAK_CRITERION_POSITION = 4
const ADEQUATE_CRITERION_POSITION = 6

function improvementPriority(score: number | null): PitchImprovementPriority {
  if (score === null || score <= WEAK_CRITERION_POSITION) return 'High'
  if (score <= ADEQUATE_CRITERION_POSITION) return 'Medium'
  return 'Low'
}

function uniqueSlideReferences(references: RubricView['slideReferences']) {
  const seen = new Set<string>()
  return references.filter((reference) => {
    if (reference.slide_number === null || reference.slide_number === undefined || reference.slide_number === '') return false
    const key = String(reference.slide_number).trim().toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 3)
}

function improvementCandidate(rubric: RubricView) {
  const criterionEntries = Object.entries(rubric.criterionScores)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
    .sort((left, right) => left[1] - right[1])
  const weakestCriterion = criterionEntries[0] || null
  const weakestName = weakestCriterion?.[0] || null
  const weakestScore = weakestCriterion?.[1] ?? (typeof rubric.score === 'number' && Number.isFinite(rubric.score) ? rubric.score : null)
  const fallbackReason = weakestName ? rubric.criterionReasoning[weakestName] : null
  const guidance = weakestName ? pitchImprovementGuidance(rubric.id, weakestName) : null
  const actions = rubric.actions.length ? rubric.actions : guidance ? [] : rubricActionItems(rubric)
  const criterionNames = [guidance?.criterionName, weakestName ? humanizeKey(weakestName) : null]
    .map((name) => normalizedText(name)).filter(Boolean)
  const matchedAction = criterionNames.length
    ? actions.find((action) => criterionNames.some((name) => normalizedText(recommendationParts(action).action).includes(name)))
    : null
  // A stored category may contain only the first few recommendations. Do not
  // attach an unrelated recommendation to the weakest criterion's explanation.
  const sourceAction = matchedAction || (guidance
    ? weakestScore !== null && weakestScore <= ADEQUATE_CRITERION_POSITION
      ? `Improve ${guidance.criterionName.toLowerCase()}`
      : null
    : rubric.score === null && !rubric.actions.length
    ? `Add the source evidence needed to assess ${rubric.name.toLowerCase()}`
    : actions[0] || null)

  if (!sourceAction) return null
  const parts = recommendationParts(
    sourceAction,
    fallbackReason || (rubric.score === null && rubric.takeaway !== 'No summary returned.' ? rubric.takeaway : null)
  )

  return {
    improvement: {
      id: rubric.id,
      categoryId: rubric.id,
      categoryName: rubric.name,
      action: parts.action,
      reason: guidance ? firstText(fallbackReason, parts.reason) : parts.reason,
      focus: guidance?.focus || (weakestScore === null ? 'Source material' : null),
      nextStep: guidance?.nextStep || (weakestScore === null
        ? 'Provide the complete, readable source material and run the review again.'
        : null),
      priority: improvementPriority(weakestScore),
      slideReferences: uniqueSlideReferences(rubric.slideReferences),
    } satisfies PitchImprovement,
    sortScore: weakestScore ?? -1,
    categoryOrder: RUBRIC_ORDER.indexOf(rubric.id) >= 0 ? RUBRIC_ORDER.indexOf(rubric.id) : 999,
  }
}

export function buildPitchImprovementPlan(reports: EvaluationResultsReport[], limit = 5): PitchImprovement[] {
  const byCategory = new Map<string, NonNullable<ReturnType<typeof improvementCandidate>>>()

  for (const report of reports) {
    for (const rubric of reportRubrics(report)) {
      const candidate = improvementCandidate(rubric)
      if (!candidate) continue
      const current = byCategory.get(rubric.id)
      if (!current || candidate.sortScore < current.sortScore) byCategory.set(rubric.id, candidate)
    }
  }

  const seenActions = new Set<string>()
  return [...byCategory.values()]
    .sort((left, right) => left.sortScore - right.sortScore || left.categoryOrder - right.categoryOrder)
    .filter(({ improvement }) => {
      const key = normalizedText(improvement.action)
      if (!key || seenActions.has(key)) return false
      seenActions.add(key)
      return true
    })
    .slice(0, Math.max(0, Math.floor(limit)))
    .map(({ improvement }) => improvement)
}

export function evidenceReferenceLabel(reference: { slide_number?: number | string }) {
  const raw = reference.slide_number
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') return `Slide ${raw}`
  const value = String(raw).trim()
  const page = value.match(/^page[-_\s]*(\d+)$/i)
  if (page) return `Page ${page[1]}`
  const slide = value.match(/^slide[-_\s]*(\d+)$/i)
  if (slide) return `Slide ${slide[1]}`
  return value
}

export function reviewerName(report: EvaluationResultsReport, index?: number) {
  return report.judge_name || (index !== undefined ? `Reviewer ${index + 1}` : 'Reviewer')
}

export function reviewerIdentity(report: EvaluationResultsReport, index: number) {
  const fullName = reviewerName(report, index)
  const match = fullName.match(/^(.+?)\s*\(([^)]+)\)\s*$/)

  return {
    name: match?.[1]?.trim() || fullName,
    role: match?.[2]?.trim() || firstText(report.judge_title, report.panel_name, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer'),
  }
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
