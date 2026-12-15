import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { PANEL_JUDGES, PANEL_PARTS, PANEL_QUESTIONS, type PanelJudge, type PanelPartId, type PanelQuestion } from './questions'

// Turns Jev's answers into each judge's scores, in code. This is the scoring
// of the 2026-12-14 test (final_result.py, design C), unchanged:
//   - an answer's value is Jev's probability-weighted level ÷ the top level (0 to 1);
//   - half of a judge's score comes from the 20 shared questions, weighted by
//     that judge (9 critical, 3 important, 1 minor), and half from the judge's
//     own questions, counted equally;
//   - each question sits under one rubric part, so a judge gets a score per
//     part (1 + 9 × weighted mean of its answers) and a weight per part, and the
//     judge's overall score is the weighted mean of the part scores;
//   - the panel score is the mean of the judges' overall scores.
// An unanswered question is left out and the rest of its half is reweighted.

export type JevAnswer = {
  /** Most likely level; a tie goes to the lower one. */
  option: number
  /** Probability-weighted level ÷ top level, 0 to 1. */
  value: number
  /** Probability-weighted level. */
  expected: number
  confidence: number | null
  probabilities: number[]
}

export type PanelAnswers = Record<string, JevAnswer>

export type QuestionImportance = 'critical' | 'important' | 'minor' | 'own'

export type JudgeQuestionScore = {
  questionId: string
  kind: 'shared' | 'own'
  importance: QuestionImportance
  /** Share of the judge's overall score, 0 to 1. */
  share: number
  value: number
}

export type JudgePartScore = {
  part: PanelPartId
  /** Share of the judge's overall score that comes from this part, 0 to 1. */
  weight: number
  /** 1 to 10, or null when none of the part's questions were answered. */
  score: number | null
  questions: JudgeQuestionScore[]
}

export type PanelJudgeScore = {
  judgeId: string
  key: string
  /** 1 to 10. */
  overall: number
  parts: JudgePartScore[]
}

export type PanelWeakAnswer = {
  questionId: string
  /** Panel points (1 to 10 scale, averaged over the judges) this answer cost the deck. */
  pointsLost: number
}

export type PanelScore = {
  judges: PanelJudgeScore[]
  /** Mean of the judges' overall scores, 1 to 10. Decks rank by this. */
  panel: number
  /** The answers that cost the panel the most points, most costly first. */
  weakest: PanelWeakAnswer[]
  /** Questions Jev did not answer; they count for nothing. */
  unanswered: string[]
}

const QUESTION_BY_ID = new Map(PANEL_QUESTIONS.map((question) => [question.id, question]))
const ALL_OWN_QUESTION_IDS = new Set(PANEL_JUDGES.flatMap((judge) => judge.ownQuestionIds))

/** The 20 questions every judge answers, in bank order. */
export const SHARED_QUESTION_IDS: readonly string[] = PANEL_QUESTIONS
  .filter((question) => !ALL_OWN_QUESTION_IDS.has(question.id))
  .map((question) => question.id)

export function panelQuestion(id: string): PanelQuestion {
  const question = QUESTION_BY_ID.get(id)
  if (!question) throw new Error(`Unknown panel question: ${id}`)
  return question
}

/** The judges of the bank for these default judge ids, in the order given. */
export function panelJudgesFor(judgeIds: readonly string[]): PanelJudge[] {
  return judgeIds.map((judgeId) => {
    const judge = PANEL_JUDGES.find((candidate) => candidate.judgeId === judgeId)
    if (!judge) throw new Error(`Judge ${judgeId} has no questions in the Jev question panel`)
    return judge
  })
}

/** The questions to put to Jev for these judges: the shared ones, then each judge's own. */
export function questionIdsFor(judges: readonly PanelJudge[]): string[] {
  return [...SHARED_QUESTION_IDS, ...judges.flatMap((judge) => judge.ownQuestionIds)]
}

function importance(weight: number): QuestionImportance {
  if (weight >= 9) return 'critical'
  if (weight >= 3) return 'important'
  return 'minor'
}

/** Each answered question's share of the judge's overall score. */
export function judgeQuestionShares(judge: PanelJudge, answers: PanelAnswers): JudgeQuestionScore[] {
  const sharedShare = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.sharedQuestionShare
  const shared = Object.entries(judge.sharedWeights).filter(([id, weight]) => weight > 0 && answers[id])
  const own = judge.ownQuestionIds.filter((id) => answers[id])
  // When one half has no answers at all, the other half carries the whole score.
  const sharedPart = !shared.length ? 0 : !own.length ? 1 : sharedShare
  const ownPart = !own.length ? 0 : 1 - sharedPart
  const sharedTotal = shared.reduce((sum, [, weight]) => sum + weight, 0)
  return [
    ...shared.map(([questionId, weight]): JudgeQuestionScore => ({
      questionId,
      kind: 'shared',
      importance: importance(weight),
      share: (sharedPart * weight) / sharedTotal,
      value: answers[questionId].value,
    })),
    ...own.map((questionId): JudgeQuestionScore => ({
      questionId,
      kind: 'own',
      importance: 'own',
      share: ownPart / own.length,
      value: answers[questionId].value,
    })),
  ]
}

function toScore(fraction: number): number {
  return 1 + 9 * fraction
}

export function scoreJudge(judge: PanelJudge, answers: PanelAnswers): PanelJudgeScore {
  const questions = judgeQuestionShares(judge, answers)
  if (!questions.length) throw new Error(`Jev answered none of ${judge.key}'s questions`)
  const parts = PANEL_PARTS.map(({ id }): JudgePartScore => {
    const inPart = questions.filter((question) => panelQuestion(question.questionId).part === id)
    const weight = inPart.reduce((sum, question) => sum + question.share, 0)
    return {
      part: id,
      weight,
      score: weight > 0 ? toScore(inPart.reduce((sum, question) => sum + question.share * question.value, 0) / weight) : null,
      questions: inPart,
    }
  })
  const overall = parts.reduce((sum, part) => sum + (part.score === null ? 0 : part.weight * part.score), 0)
  return { judgeId: judge.judgeId, key: judge.key, overall, parts }
}

export function scorePanel(judges: readonly PanelJudge[], answers: PanelAnswers): PanelScore {
  if (!judges.length) throw new Error('The question panel needs at least one judge')
  const scored = judges.map((judge) => scoreJudge(judge, answers))
  const lost = new Map<string, number>()
  for (const judge of scored) {
    for (const part of judge.parts) {
      for (const question of part.questions) {
        lost.set(question.questionId, (lost.get(question.questionId) ?? 0) + (9 * question.share * (1 - question.value)) / scored.length)
      }
    }
  }
  const limit = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.recommendations
  const weakest = [...lost.entries()]
    .filter(([, points]) => points > 1e-9)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([questionId, pointsLost]) => ({ questionId, pointsLost }))
  return {
    judges: scored,
    panel: scored.reduce((sum, judge) => sum + judge.overall, 0) / scored.length,
    weakest,
    unanswered: questionIdsFor(judges).filter((id) => !answers[id]),
  }
}
