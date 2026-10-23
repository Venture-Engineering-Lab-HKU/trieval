import type { EvaluationResultsReport, RubricView } from './contracts'
import { normalizedText, reportRubrics, rubricConcernItems, rubricStrengthItems, sortRubrics, evidenceReferenceLabel, type PitchImprovement } from './results-view'

// Founder-facing reading of judge-owned reports. There is no panel-level
// score: leanings reuse the pipeline's own rule (a judge backs a pitch when more
// than half of its scored categories reach 7), areas are described by their
// range across judges, and a judge's ring shows the mean of that judge's areas.
export const STRONG_CATEGORY_SCORE = 7
export const WEAK_CATEGORY_SCORE = 6

export type JudgeLean = {
  backs: boolean
  strongCount: number
  scoredCount: number
}

export type ReadinessLevel = 'ready' | 'close' | 'not_ready'

export type FounderVerdict = {
  level: ReadinessLevel
  backers: number
  judges: number
  strongest: AreaRange | null
  weakest: AreaRange | null
}

function scoredRubrics(report: EvaluationResultsReport) {
  return reportRubrics(report).filter((rubric): rubric is RubricView & { score: number } =>
    typeof rubric.score === 'number' && Number.isFinite(rubric.score))
}

export function judgeLean(report: EvaluationResultsReport): JudgeLean {
  const scores = scoredRubrics(report).map((rubric) => rubric.score)
  const strongCount = scores.filter((score) => score >= STRONG_CATEGORY_SCORE).length
  return { backs: scores.length > 0 && strongCount > scores.length / 2, strongCount, scoredCount: scores.length }
}

export function judgeAverage(report: EvaluationResultsReport) {
  const scores = scoredRubrics(report).map((rubric) => rubric.score)
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
}

export type AreaRange = {
  id: string
  name: string
  low: number
  high: number
}

export type JudgeOverall = {
  best: (RubricView & { score: number }) | null
  worst: (RubricView & { score: number }) | null
  liked: string | null
  wants: string | null
}

// One judge's overall evaluation in plain words: where they score highest and
// lowest, the first strength behind the high score and the first concern
// behind the low one.
export function judgeOverall(report: EvaluationResultsReport): JudgeOverall {
  const scored = scoredRubrics(report)
  if (!scored.length) return { best: null, worst: null, liked: null, wants: null }
  const ordered = [...scored].sort((left, right) => right.score - left.score)
  const best = ordered[0]
  const worst = ordered.length > 1 ? ordered[ordered.length - 1] : null
  const liked = best.strengths[0] || rubricStrengthItems(best)[0] || null
  const wants = worst ? distinctItems(rubricConcernItems(worst), [liked])[0] || null : null
  return { best, worst, liked, wants }
}

export function areaRanges(reports: EvaluationResultsReport[]): AreaRange[] {
  const byId = new Map<string, { name: string; scores: number[] }>()
  for (const report of reports) {
    for (const rubric of scoredRubrics(report)) {
      const entry = byId.get(rubric.id) || { name: rubric.name, scores: [] }
      entry.scores.push(rubric.score)
      byId.set(rubric.id, entry)
    }
  }
  return sortRubrics([...byId.entries()].map(([id, { name, scores }]) => ({
    id, name, low: Math.min(...scores), high: Math.max(...scores),
  })))
}

// Ordering only: the midpoint of each range is never shown as a score.
const midpoint = (area: AreaRange) => (area.low + area.high) / 2

export function founderVerdict(reports: EvaluationResultsReport[]): FounderVerdict {
  const leans = reports.map(judgeLean).filter((lean) => lean.scoredCount > 0)
  const backers = leans.filter((lean) => lean.backs).length
  const areas = areaRanges(reports)
  const ordered = [...areas].sort((left, right) => midpoint(right) - midpoint(left))
  const level: ReadinessLevel = leans.length > 0 && backers === leans.length ? 'ready' : backers > 0 ? 'close' : 'not_ready'
  return {
    level,
    backers,
    judges: leans.length,
    strongest: ordered.length > 1 ? ordered[0] : null,
    weakest: ordered.length > 1 ? ordered[ordered.length - 1] : null,
  }
}

export function improvementAgreement(improvement: PitchImprovement, reports: EvaluationResultsReport[]) {
  let flagged = 0
  let judges = 0
  for (const report of reports) {
    const rubric = reportRubrics(report).find((item) => item.id === improvement.categoryId)
    if (!rubric) continue
    judges += 1
    if (rubric.score === null || rubric.score <= WEAK_CATEGORY_SCORE) flagged += 1
  }
  return { flagged, judges }
}

// Generated category notes from earlier report versions restate the score and
// the method rather than a finding. Hide them so the finding leads.
const METHOD_TAKEAWAY = /gives \d+(?:\.\d+)?\/10\b|underlying evidence remains identical/i
const METHOD_COMMENT = /category-specific judge opinions|no judge-level or panel-level overall score/i

export function findingTakeaway(rubric: RubricView, repeats: string[] = []) {
  const takeaway = rubric.takeaway?.trim()
  if (!takeaway || takeaway === 'No summary returned.' || METHOD_TAKEAWAY.test(takeaway)) return null
  return distinctItems([takeaway], repeats)[0] || null
}

export function judgeNote(report: EvaluationResultsReport) {
  const comment = report.comments?.trim()
  return comment && !METHOD_COMMENT.test(comment) ? comment : null
}

export function distinctItems(items: string[], exclude: Array<string | null | undefined> = []) {
  const seen = new Set(exclude.map((value) => normalizedText(value)).filter(Boolean))
  return items.filter((item) => {
    const key = normalizedText(item)
    if (!key) return false
    for (const existing of seen) if (existing.includes(key) || key.includes(existing)) return false
    seen.add(key)
    return true
  })
}

export function distinctReferenceLabels(references: RubricView['slideReferences']) {
  const seen = new Set<string>()
  const labels: string[] = []
  for (const reference of references) {
    const label = evidenceReferenceLabel(reference)
    const normalized = label?.replace(/^p(?:age)?\.?\s*/i, 'page ').toLowerCase().replace(/\s+/g, ' ').trim()
    if (!label || !normalized || seen.has(normalized)) continue
    seen.add(normalized)
    labels.push(/^p\.?\s*\d+$/i.test(label) ? `Page ${label.replace(/\D/g, '')}` : label)
  }
  return labels
}

export function criterionLabel(id: string) {
  const text = id.replace(/_/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}
