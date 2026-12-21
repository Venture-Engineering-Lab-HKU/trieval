import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { bankJudgesFor, bankQuestion, DEFAULT_QUESTION_BANK, hasPartWeights, type QuestionBank } from './bank'
import type { PanelJudge, PanelQuestion } from './questions'

// Turns Jev's answers into each judge's scores, in code. The scoring of the
// 2026-12-14 test (final_result.py, design C), on the scale fitted to human
// graders on 2026-12-18 (scoring-config.ts: scoreCurve, leaveOut):
//   - an answer's value is Jev's probability-weighted level ÷ the top level (0 to 1);
//   - half of a judge's score comes from the 20 shared questions, weighted by
//     that judge (9 critical, 3 important, 1 minor), and half from the judge's
//     own questions, counted equally;
//   - each question sits under one rubric part, so a judge gets a score per
//     part (1 + 9 × weighted mean of its answers ^ scoreCurve) and a weight per
//     part, and the judge's overall score is the weighted mean of the part scores;
//   - the panel score is the mean of the judges' overall scores.
// Left-out questions (proof only a launched company has) are not asked and
// count for nothing. An unanswered question is left out and the rest of its
// half is reweighted. AS_TESTED_SCALE gives the 2026-12-14 numbers exactly.
//
// A template's bank (template-bank.ts) scores the same way, except that its
// parts carry the template's criterion weights: each part's share of a judge's
// overall score is the criterion's weight, and the judge's own weights only
// spread that share over the part's questions.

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
  part: string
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
  /**
   * Panel points this answer cost the deck, averaged over the judges, on the
   * straight-line scale (9 × share × gap). It orders the recommendations.
   */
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

/** How answers become scores: the curve from answer share to 1-10, and the bank questions left out. */
export type PanelScale = {
  curve: number
  leaveOut: readonly string[]
}

const SCORING = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring

/** The scale production scores on (scoring-config.ts). */
export const PANEL_SCALE: PanelScale = { curve: SCORING.scoreCurve, leaveOut: SCORING.leaveOut }

/** The straight-line scale with every question, as tested on 2026-12-14. */
export const AS_TESTED_SCALE: PanelScale = { curve: 1, leaveOut: [] }

/** The 20 questions every judge of the default bank answers, in bank order. */
export const SHARED_QUESTION_IDS: readonly string[] = DEFAULT_QUESTION_BANK.sharedQuestionIds

export function panelQuestion(id: string, bank: QuestionBank = DEFAULT_QUESTION_BANK): PanelQuestion {
  return bankQuestion(bank, id)
}

/** The bank's judges for these judge ids, in the order given. */
export function panelJudgesFor(judgeIds: readonly string[], bank: QuestionBank = DEFAULT_QUESTION_BANK): PanelJudge[] {
  return bankJudgesFor(bank, judgeIds)
}

function counts(scale: PanelScale): (id: string) => boolean {
  const leftOut = new Set(scale.leaveOut)
  return (id) => !leftOut.has(id)
}

/** The questions to put to Jev for these judges: the shared ones, then each judge's own, without left-out ones. */
export function questionIdsFor(judges: readonly PanelJudge[], scale: PanelScale = PANEL_SCALE, bank: QuestionBank = DEFAULT_QUESTION_BANK): string[] {
  return [...new Set([...bank.sharedQuestionIds, ...judges.flatMap((judge) => judge.ownQuestionIds)])].filter(counts(scale))
}

/** A share of the best answers (0 to 1) on the 1 to 10 scale. */
export function scoreFromShare(fraction: number, scale: PanelScale = PANEL_SCALE): number {
  return 1 + 9 * Math.min(1, Math.max(0, fraction)) ** scale.curve
}

function importance(weight: number): QuestionImportance {
  if (weight >= 9) return 'critical'
  if (weight >= 3) return 'important'
  return 'minor'
}

/** Each answered question's share of the judge's overall score. */
export function judgeQuestionShares(judge: PanelJudge, answers: PanelAnswers, scale: PanelScale = PANEL_SCALE): JudgeQuestionScore[] {
  const sharedShare = SCORING.sharedQuestionShare
  const counted = counts(scale)
  const shared = Object.entries(judge.sharedWeights).filter(([id, weight]) => weight > 0 && answers[id] && counted(id))
  const own = judge.ownQuestionIds.filter((id) => answers[id] && counted(id))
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

/**
 * With template weights, each answered part takes its criterion's share of the
 * overall score (shares of unanswered parts go to the rest), and its
 * questions split that share in the judge's own proportions.
 */
function withPartWeights(parts: JudgePartScore[], bank: QuestionBank): JudgePartScore[] {
  const target = new Map(bank.parts.map((part) => [part.id, part.weight ?? 0]))
  const answered = parts.filter((part) => part.weight > 0 && (target.get(part.part) ?? 0) > 0)
  const total = answered.reduce((sum, part) => sum + (target.get(part.part) ?? 0), 0)
  return parts.map((part) => {
    const weight = total > 0 && answered.includes(part) ? (target.get(part.part) ?? 0) / total : 0
    return {
      ...part,
      weight,
      score: weight > 0 ? part.score : null,
      questions: part.questions.map((question) => ({ ...question, share: part.weight > 0 ? (question.share / part.weight) * weight : 0 })),
    }
  })
}

export function scoreJudge(judge: PanelJudge, answers: PanelAnswers, scale: PanelScale = PANEL_SCALE, bank: QuestionBank = DEFAULT_QUESTION_BANK): PanelJudgeScore {
  const questions = judgeQuestionShares(judge, answers, scale)
  if (!questions.length) throw new Error(`Jev answered none of ${judge.key}'s questions`)
  const byJudge = bank.parts.map(({ id }): JudgePartScore => {
    const inPart = questions.filter((question) => bankQuestion(bank, question.questionId).part === id)
    const weight = inPart.reduce((sum, question) => sum + question.share, 0)
    return {
      part: id,
      weight,
      score: weight > 0 ? scoreFromShare(inPart.reduce((sum, question) => sum + question.share * question.value, 0) / weight, scale) : null,
      questions: inPart,
    }
  })
  const parts = hasPartWeights(bank) ? withPartWeights(byJudge, bank) : byJudge
  const overall = parts.reduce((sum, part) => sum + (part.score === null ? 0 : part.weight * part.score), 0)
  return { judgeId: judge.judgeId, key: judge.key, overall, parts }
}

export function scorePanel(judges: readonly PanelJudge[], answers: PanelAnswers, scale: PanelScale = PANEL_SCALE, bank: QuestionBank = DEFAULT_QUESTION_BANK): PanelScore {
  if (!judges.length) throw new Error('The question panel needs at least one judge')
  const scored = judges.map((judge) => scoreJudge(judge, answers, scale, bank))
  const lost = new Map<string, number>()
  for (const judge of scored) {
    for (const part of judge.parts) {
      for (const question of part.questions) {
        lost.set(question.questionId, (lost.get(question.questionId) ?? 0) + (9 * question.share * (1 - question.value)) / scored.length)
      }
    }
  }
  const limit = SCORING.recommendations
  const weakest = [...lost.entries()]
    .filter(([, points]) => points > 1e-9)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([questionId, pointsLost]) => ({ questionId, pointsLost }))
  return {
    judges: scored,
    panel: scored.reduce((sum, judge) => sum + judge.overall, 0) / scored.length,
    weakest,
    unanswered: questionIdsFor(judges, scale, bank).filter((id) => !answers[id]),
  }
}
