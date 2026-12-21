import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { bankQuestion, DEFAULT_QUESTION_BANK, type QuestionBank } from './bank'
import type { PanelJudge } from './questions'
import type { JudgeQuestionScore, PanelAnswers, PanelJudgeScore, PanelScore } from './scoring'

// Picks the points a report makes, in code, before any words are written.
// Every strength and concern rests on one of Jev's answers, so the writer can
// only word a point, never choose or invent one.
//
//   - The deck summary uses the shared questions every judge asks. Its
//     strengths are strong answers that earned the panel the most points, one
//     rubric part at a time so they cover the deck; its concerns are the
//     answers that cost the most. Each concern gets a fix, and the fixes are
//     the report's recommendations.
//   - Each judge adds points from their own questions first, then from shared
//     questions that matter to that judge and that no other part of the report
//     used, so judges don't repeat the summary or each other.

const REPORT = PITCH_DECK_SCORING_CONFIG.jevQuestions.report
const RECOMMENDATIONS = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.recommendations

export type PointKind = 'strength' | 'concern'

export type PointPick = {
  questionId: string
  kind: PointKind
  /**
   * Points (1 to 10 scale) the answer earned (strength) or cost (concern):
   * averaged over the judges for the deck summary, for one judge otherwise.
   */
  points: number
}

export type JudgePicks = { strengths: PointPick[]; concerns: PointPick[] }

export type ReportPicks = {
  deck: {
    strengths: PointPick[]
    /** One per recommendation, most costly first; the first `deckConcerns` are shown as concerns. */
    concerns: PointPick[]
  }
  /** By judge key. */
  judges: Record<string, JudgePicks>
}

type Scored = JudgeQuestionScore

function judgeQuestions(judge: PanelJudgeScore): Scored[] {
  return judge.parts.flatMap((part) => part.questions)
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** Panel points each shared question earned and cost, averaged over the judges. */
function sharedPanelPoints(score: PanelScore, bank: QuestionBank): Map<string, { earned: number; lost: number; value: number }> {
  const shared = new Set(bank.sharedQuestionIds)
  const totals = new Map<string, { earned: number; lost: number; value: number }>()
  for (const judge of score.judges) {
    for (const question of judgeQuestions(judge)) {
      if (!shared.has(question.questionId)) continue
      const total = totals.get(question.questionId) ?? { earned: 0, lost: 0, value: question.value }
      total.earned += (9 * question.share * question.value) / score.judges.length
      total.lost += (9 * question.share * (1 - question.value)) / score.judges.length
      totals.set(question.questionId, total)
    }
  }
  return totals
}

function judgePicks(
  panelJudge: PanelJudge,
  scored: PanelJudgeScore,
  answers: PanelAnswers,
  used: Set<string>,
): JudgePicks {
  const questions = judgeQuestions(scored)
  const own = new Set(panelJudge.ownQuestionIds)
  const strong = (question: Scored) => question.value >= REPORT.strengthFrom
  const weak = (question: Scored) => question.value < REPORT.concernBelow
  const earned = (question: Scored) => 9 * question.share * question.value
  const lost = (question: Scored) => 9 * question.share * (1 - question.value)

  const pick = (
    test: (question: Scored) => boolean,
    ownOrder: (left: Scored, right: Scored) => number,
    points: (question: Scored) => number,
    limit: number,
    kind: PointKind,
  ): PointPick[] => {
    // The judge's own questions in bank order, so ties keep a stable order.
    const ownFirst = panelJudge.ownQuestionIds
      .map((id) => questions.find((question) => question.questionId === id))
      .filter((question): question is Scored => Boolean(question && answers[question.questionId] && test(question)))
      .sort(ownOrder)
    // Shared questions fill in only where they matter to this judge, and each
    // is used once in the whole report.
    const sharedFill = questions
      .filter((question) => !own.has(question.questionId) && question.importance !== 'minor' && !used.has(question.questionId) && test(question))
      .sort((left, right) => points(right) - points(left))
    const picked = [...ownFirst, ...sharedFill].slice(0, limit)
    for (const question of picked) if (!own.has(question.questionId)) used.add(question.questionId)
    return picked.map((question) => ({ questionId: question.questionId, kind, points: round(points(question)) }))
  }

  return {
    strengths: pick(strong, (left, right) => right.value - left.value, earned, REPORT.judgeStrengths, 'strength'),
    concerns: pick(weak, (left, right) => left.value - right.value, lost, REPORT.judgeConcerns, 'concern'),
  }
}

export function pickReportPoints(input: {
  judges: readonly PanelJudge[]
  score: PanelScore
  answers: PanelAnswers
  bank?: QuestionBank
}): ReportPicks {
  const bank = input.bank ?? DEFAULT_QUESTION_BANK
  const panel = [...sharedPanelPoints(input.score, bank).entries()]
  const strong = panel
    .filter(([, total]) => total.value >= REPORT.strengthFrom)
    .sort((left, right) => right[1].earned - left[1].earned)
  // The best strong answer of each rubric part first, then the next best overall.
  const seenParts = new Set<string>()
  const firstOfPart = strong.filter(([questionId]) => {
    const part = bankQuestion(bank, questionId).part
    if (seenParts.has(part)) return false
    seenParts.add(part)
    return true
  })
  const strengths = [...firstOfPart, ...strong.filter((item) => !firstOfPart.includes(item))]
    .slice(0, REPORT.deckStrengths)
    .sort((left, right) => right[1].earned - left[1].earned)
    .map(([questionId, total]): PointPick => ({ questionId, kind: 'strength', points: round(total.earned) }))
  const strengthIds = new Set(strengths.map((item) => item.questionId))
  const concerns = panel
    .filter(([questionId, total]) => !strengthIds.has(questionId) && total.lost > 1e-9)
    .sort((left, right) => right[1].lost - left[1].lost)
    .slice(0, RECOMMENDATIONS)
    .map(([questionId, total]): PointPick => ({ questionId, kind: 'concern', points: round(total.lost) }))

  const used = new Set([...strengthIds, ...concerns.map((item) => item.questionId)])
  const judges = Object.fromEntries(input.judges.map((panelJudge) => {
    const scored = input.score.judges.find((judge) => judge.judgeId === panelJudge.judgeId)
    if (!scored) throw new Error(`No score for ${panelJudge.key}`)
    return [panelJudge.key, judgePicks(panelJudge, scored, input.answers, used)]
  }))
  return { deck: { strengths, concerns }, judges }
}
