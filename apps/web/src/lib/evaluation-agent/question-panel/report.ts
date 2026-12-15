import type { Judge } from '@/lib/types'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { QUESTION_PANEL_PIPELINE, QUESTION_PANEL_REPORT_VERSION } from './contract'
import type { EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult, ReviewerRubricEvaluationResult } from '../types'
import { PANEL_PARTS, QUESTION_PANEL_BANK_VERSION, type PanelJudge } from './questions'
import { panelQuestion, type JudgePartScore, type JudgeQuestionScore, type PanelAnswers, type PanelScore } from './scoring'
import { levelText, type WrittenWords } from './writer'

// Builds the saved report in the judge-owned report shape that every existing
// page, export and ranking already reads: one opinion per judge, with a score
// for each rubric part, the answers behind it, and the judge's comment. Only
// the rubric parts and the words differ from the previous method.

export { QUESTION_PANEL_PIPELINE, QUESTION_PANEL_REPORT_VERSION }

const SCORING = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring
const PART_NAME = new Map(PANEL_PARTS.map((part) => [part.id, part.name]))
const STRONG = 2 / 3
const WEAK = 1 / 3

function oneDecimal(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10
}

function twoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function toScore(value: number): number {
  return oneDecimal(1 + 9 * value)
}

function verdict(score: number | null): 'yes' | 'borderline' | 'no' | null {
  if (score === null) return null
  if (score >= SCORING.backItScore) return 'yes'
  if (score >= SCORING.borderlineScore) return 'borderline'
  return 'no'
}

function answerNote(question: JudgeQuestionScore, answers: PanelAnswers): string {
  return `${panelQuestion(question.questionId).label}: ${levelText(question.questionId, answers)}`
}

function strongest(questions: JudgeQuestionScore[], answers: PanelAnswers, limit = 3): string[] {
  return questions
    .filter((question) => question.value >= STRONG)
    .sort((left, right) => right.share * right.value - left.share * left.value)
    .slice(0, limit)
    .map((question) => answerNote(question, answers))
}

function weakest(questions: JudgeQuestionScore[], answers: PanelAnswers, limit = 3): string[] {
  return questions
    .filter((question) => question.value <= WEAK)
    .sort((left, right) => right.share * (1 - right.value) - left.share * (1 - left.value))
    .slice(0, limit)
    .map((question) => answerNote(question, answers))
}

export type PanelRecommendation = {
  questionId: string
  part: string
  pointsLost: number
  /** What to change, from the writer; a plain prompt from the answer levels when the writer had nothing. */
  text: string
  written: boolean
}

/** One recommendation per weak answer: the writer's words, or what a stronger deck shows. */
export function panelRecommendations(score: PanelScore, answers: PanelAnswers, words: WrittenWords | null): PanelRecommendation[] {
  return score.weakest.map((weak, index) => {
    const question = panelQuestion(weak.questionId)
    const written = words?.recommendations[index]?.trim() || ''
    const answer = answers[weak.questionId]
    const better = answer ? question.levels.slice(answer.option + 1) : question.levels.slice(1)
    const fallback = better.length
      ? `${question.label}: aim for "${better[better.length - 1]}"`
      : `${question.label}: add clearer evidence`
    return {
      questionId: weak.questionId,
      part: question.part,
      pointsLost: twoDecimals(weak.pointsLost),
      text: written || fallback,
      written: Boolean(written),
    }
  })
}

/**
 * The action plan splits an item at its first ": " into the action and its
 * reason, so the writer's own colons are softened and the reason names the answer.
 */
function actionItem(recommendation: PanelRecommendation, answers: PanelAnswers): string {
  const question = panelQuestion(recommendation.questionId)
  const action = recommendation.text.replace(/:\s/g, ' - ')
  return `${action}: ${question.label}: the deck shows "${levelText(recommendation.questionId, answers)}"`
}

function fallbackComment(judge: PanelJudge, overall: number, questions: JudgeQuestionScore[], answers: PanelAnswers): string {
  const own = questions.filter((question) => question.kind === 'own').sort((left, right) => right.value - left.value)
  const best = own[0]
  const worst = own[own.length - 1]
  const parts = [`${judge.key} scores the deck ${oneDecimal(overall).toFixed(1)}/10.`]
  if (best) parts.push(`Strongest of ${judge.key}'s own questions: ${answerNote(best, answers)}.`)
  if (worst && worst !== best) parts.push(`Weakest: ${answerNote(worst, answers)}.`)
  return parts.join(' ')
}

function partTake(judge: Judge, panelJudge: PanelJudge, part: JudgePartScore): string {
  const name = PART_NAME.get(part.part) ?? part.part
  if (part.score === null) return `${judge.name} has no answered questions for ${name}.`
  const shared = part.questions.filter((question) => question.kind === 'shared').length
  const own = part.questions.length - shared
  const from = [shared ? `${shared} shared` : null, own ? `${own} of ${panelJudge.key}'s own` : null].filter(Boolean).join(' and ')
  return `${judge.name} gives ${oneDecimal(part.score).toFixed(1)}/10 for ${name}, from ${from} question${part.questions.length === 1 ? '' : 's'}. ` +
    `${name} is ${Math.round(part.weight * 100)}% of ${panelJudge.key}'s overall score.`
}

export function buildQuestionPanelReport(input: {
  judges: Judge[]
  panelJudges: readonly PanelJudge[]
  score: PanelScore
  answers: PanelAnswers
  words: WrittenWords | null
  evaluationDepth: EvaluationDepth
}): { reviewerEvaluations: ReviewerEvaluationResult[]; summary: EvaluationReportSummary; recommendations: PanelRecommendation[] } {
  const recommendations = panelRecommendations(input.score, input.answers, input.words)

  const reviewerEvaluations = input.judges.map((judge, index): ReviewerEvaluationResult => {
    const panelJudge = input.panelJudges[index]
    const scored = input.score.judges.find((item) => item.judgeId === panelJudge?.judgeId)
    if (!panelJudge || !scored || panelJudge.judgeId !== judge.judge_id) throw new Error(`No question panel score for judge ${judge.judge_id}`)
    const allQuestions = scored.parts.flatMap((part) => part.questions)
    const counted = new Set(allQuestions.map((question) => question.questionId))
    const judgeRecommendations = recommendations.filter((item) => counted.has(item.questionId))

    const rubricEvaluations = scored.parts
      .filter((part) => part.weight > 0)
      .map((part): ReviewerRubricEvaluationResult => {
        const score = part.score === null ? null : oneDecimal(part.score)
        const labels = part.questions.map((question) => panelQuestion(question.questionId).label)
        return {
          rubric_id: part.part,
          rubric_name: PART_NAME.get(part.part) ?? part.part,
          run_mode: input.evaluationDepth,
          overall_score: score,
          recommendation: verdict(score),
          strengths: strongest(part.questions, input.answers),
          concerns: weakest(part.questions, input.answers),
          recommendations: judgeRecommendations
            .filter((item) => item.part === part.part)
            .map((item) => actionItem(item, input.answers)),
          judge_specific_take: partTake(judge, panelJudge, part),
          visual_grounding: null,
          criterion_scores: Object.fromEntries(part.questions.map((question, position) => [labels[position], toScore(question.value)])),
          criterion_reasoning: Object.fromEntries(part.questions.map((question, position) => [labels[position], levelText(question.questionId, input.answers)])),
          slide_references: [],
          repaired_json: false,
          error: score === null ? 'None of this part\'s questions were answered.' : null,
          raw_response: {
            pipeline: QUESTION_PANEL_PIPELINE,
            report_contract_version: QUESTION_PANEL_REPORT_VERSION,
            aggregation: 'none',
            part: part.part,
            weight: part.weight,
            score: part.score,
            questions: part.questions.map((question) => ({
              id: question.questionId,
              label: panelQuestion(question.questionId).label,
              kind: question.kind,
              importance: question.importance,
              share: question.share,
              value: question.value,
              answer: levelText(question.questionId, input.answers),
              confidence: input.answers[question.questionId]?.confidence ?? null,
            })),
          },
        }
      })

    const overall = oneDecimal(scored.overall)
    const backs = overall >= SCORING.backItScore
    return {
      judge,
      overall_score: overall,
      pass_fail: backs,
      recommend_vote: backs ? 'Y' : 'N',
      criterion_scores: Object.fromEntries(rubricEvaluations.flatMap((item) =>
        typeof item.overall_score === 'number' ? [[item.rubric_id, item.overall_score]] : [])),
      criterion_reasoning: Object.fromEntries(rubricEvaluations.map((item) => [item.rubric_id, item.judge_specific_take || ''])),
      comments: input.words?.comments[panelJudge.key] || fallbackComment(panelJudge, scored.overall, allQuestions, input.answers),
      rejection_reasons: [],
      pros: strongest(allQuestions, input.answers),
      cons: weakest(allQuestions, input.answers),
      recommendations: judgeRecommendations.map((item) => item.text),
      prompt_used: QUESTION_PANEL_BANK_VERSION,
      raw_response: {
        pipeline: QUESTION_PANEL_PIPELINE,
        report_contract_version: QUESTION_PANEL_REPORT_VERSION,
        aggregation: 'none',
        scoring_method: 'jev-questions',
        judge_key: panelJudge.key,
        overall: scored.overall,
        part_weights: Object.fromEntries(scored.parts.map((part) => [part.part, part.weight])),
        panel_score: input.score.panel,
        comment_written_by_model: Boolean(input.words?.comments[panelJudge.key]),
      },
      rubric_evaluations: rubricEvaluations,
    }
  })

  const passCount = reviewerEvaluations.filter((evaluation) => evaluation.pass_fail).length
  const reviewerCount = reviewerEvaluations.length
  const criteriaAverages = Object.fromEntries(PANEL_PARTS.flatMap(({ id }) => {
    const scores = input.score.judges
      .flatMap((judge) => judge.parts.filter((part) => part.part === id && part.weight > 0 && part.score !== null))
      .map((part) => part.score as number)
    return scores.length ? [[id, oneDecimal(scores.reduce((sum, value) => sum + value, 0) / scores.length)]] : []
  }))

  return {
    reviewerEvaluations,
    recommendations,
    summary: {
      // The panel score: the mean of the judges' overall scores. Decks rank by it.
      average_score: twoDecimals(input.score.panel),
      pass_count: passCount,
      reviewer_count: reviewerCount,
      pass_rate: reviewerCount ? Math.round((passCount / reviewerCount) * 100) : 0,
      // Judge-owned reports publish no panel decision, as before.
      decision: 'partial',
      criteria_averages: criteriaAverages,
      strengths: [],
      concerns: [],
      recommendations: recommendations.map((item) => item.text),
    },
  }
}
