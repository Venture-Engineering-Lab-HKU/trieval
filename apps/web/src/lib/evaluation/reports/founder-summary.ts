import type { EvaluationResultsReport, RubricView } from './contracts'
import { normalizedText, reportRubrics } from './results-view'

// Founder-facing reading of judge-owned reports. There is no panel-level
// score: a judge backs a pitch by the pipeline's own rule (more than half of
// its scored categories reach 7), and a judge's ring shows the mean of that
// judge's areas.
export const STRONG_CATEGORY_SCORE = 7

function scoredRubrics(report: EvaluationResultsReport) {
  return reportRubrics(report).filter((rubric): rubric is RubricView & { score: number } =>
    typeof rubric.score === 'number' && Number.isFinite(rubric.score))
}

export function judgeLean(report: EvaluationResultsReport) {
  const scores = scoredRubrics(report).map((rubric) => rubric.score)
  const strongCount = scores.filter((score) => score >= STRONG_CATEGORY_SCORE).length
  return { backs: scores.length > 0 && strongCount > scores.length / 2, strongCount, scoredCount: scores.length }
}

export function judgeAverage(report: EvaluationResultsReport) {
  const scores = scoredRubrics(report).map((rubric) => rubric.score)
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
}

export function founderVerdict(reports: EvaluationResultsReport[]) {
  const leans = reports.map(judgeLean).filter((lean) => lean.scoredCount > 0)
  return { backers: leans.filter((lean) => lean.backs).length, judges: leans.length }
}

// Generated category notes from earlier report versions restate the score and
// the method rather than a finding. Hide them so the finding leads.
const METHOD_TAKEAWAY = /gives \d+(?:\.\d+)?\/10\b|underlying evidence remains identical/i

export function findingTakeaway(rubric: RubricView, repeats: string[] = []) {
  const takeaway = rubric.takeaway?.trim()
  if (!takeaway || takeaway === 'No summary returned.' || METHOD_TAKEAWAY.test(takeaway)) return null
  return distinctItems([takeaway], repeats)[0] || null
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
