import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import { PITCH_DECK_SCORING_CONFIG } from '@/lib/evaluation-agent/scoring-config'

/**
 * Which scoring a new submission gets, as far as the form can tell. Mirrors the
 * server rule (job-runner usesJudgeOwnedTemplate): only the default Pitch Deck
 * template with default judges gets the panel score; a custom template or any
 * custom judge falls back to the older direct GPT review, which the leaderboard
 * lists as "Old method". Null: it depends on the team's template.
 */
export type SubmissionScoring = 'panel' | 'older'

export function submissionScoring(input: {
  independent: boolean
  defaultTemplate: boolean
  manual: boolean
  judgeIds: readonly string[]
}): SubmissionScoring | null {
  const defaults = new Set<string>(DEFAULT_PITCH_DECK_JUDGE_IDS)
  if (input.manual && input.judgeIds.some((id) => !defaults.has(id))) return 'older'
  if (!input.independent) return null
  return input.defaultTemplate && PITCH_DECK_SCORING_CONFIG.method === 'jev-questions' ? 'panel' : 'older'
}

export const SUBMISSION_SCORING_TEXT: Record<SubmissionScoring, string> = {
  panel: 'Jev panel score · ranks on team leaderboards',
  older: 'Custom judges or template: older GPT scoring · not on leaderboards',
}
