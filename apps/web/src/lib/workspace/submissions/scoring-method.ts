import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'

/**
 * Which questions a new submission is scored on, as far as the form can tell.
 * Every submission gets a Jev panel score. The default Pitch Deck template with
 * default judges uses the tested questions (four parts); any other template or
 * custom judge uses questions DeepSeek writes once from that template's
 * criteria and judges. Null: it depends on the team's template.
 */
export type SubmissionScoring = 'panel' | 'template'

export function submissionScoring(input: {
  independent: boolean
  defaultTemplate: boolean
  manual: boolean
  judgeIds: readonly string[]
}): SubmissionScoring | null {
  const defaults = new Set<string>(DEFAULT_PITCH_DECK_JUDGE_IDS)
  if (input.manual && input.judgeIds.some((id) => !defaults.has(id))) return 'template'
  if (!input.independent) return null
  return input.defaultTemplate ? 'panel' : 'template'
}

export const SUBMISSION_SCORING_TEXT: Record<SubmissionScoring, string> = {
  panel: 'Jev panel score · ranks on team leaderboards',
  template: 'Jev panel score on this template\u2019s criteria and judges',
}
