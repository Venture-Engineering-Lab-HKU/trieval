import type { EvaluationMetric } from '@/lib/types'
import { getVenturePitchReviewMetrics } from '@/lib/profiles/default-venture-profile'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import { PANEL_PARTS } from './question-panel/questions'

// The default Pitch Deck panel: the ten default judges on the default rubric.
// A job on it gets all ten judges in their fixed order and the tested question
// bank; any other panel is scored from a template's bank (question-panel).

export { DEFAULT_PITCH_DECK_JUDGE_IDS }
export const MINIMUM_PANEL_JUDGE_COUNT = 3

function rubricShape(metrics: readonly EvaluationMetric[]) {
  return metrics.map((metric) => ({
    id: metric.id,
    name: metric.name,
    weight: Number(metric.weight),
  }))
}

/**
 * The default rubric: the older five-part default (still stored on many
 * teams), or the four parts the Jev panel scores, at equal weights.
 */
export function isDefaultPitchDeckRubric(metrics: readonly EvaluationMetric[]): boolean {
  if (!metrics.length) return true
  if (JSON.stringify(rubricShape(metrics)) === JSON.stringify(rubricShape(getVenturePitchReviewMetrics()))) return true
  const ids = metrics.map((metric) => metric.id)
  const weights = metrics.map((metric) => Number(metric.weight))
  return ids.length === PANEL_PARTS.length &&
    PANEL_PARTS.every((part) => ids.includes(part.id)) &&
    weights.every((weight) => Math.abs(weight - weights[0]) < 1e-9)
}

/** A manual pick of three or more default judges and nothing else. */
export function isDefaultPitchDeckJudgeSelection(judgeIds: readonly string[]): boolean {
  const ids = new Set(judgeIds)
  const defaultIds = new Set<string>(DEFAULT_PITCH_DECK_JUDGE_IDS)
  return ids.size === judgeIds.length &&
    ids.size >= MINIMUM_PANEL_JUDGE_COUNT &&
    ids.size <= DEFAULT_PITCH_DECK_JUDGE_IDS.length &&
    judgeIds.every((judgeId) => defaultIds.has(judgeId))
}
