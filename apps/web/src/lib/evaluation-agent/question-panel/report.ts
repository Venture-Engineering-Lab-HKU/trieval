import type { Judge } from '@/lib/types'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { QUESTION_PANEL_PIPELINE, QUESTION_PANEL_REPORT_VERSION } from './contract'
import type { EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult, ReviewerRubricEvaluationResult } from '../types'
import { bankPartName, bankQuestion, DEFAULT_QUESTION_BANK, type QuestionBank } from './bank'
import type { PointKind, PointPick, ReportPicks } from './points'
import type { PanelJudge } from './questions'
import { scoreFromShare, type JudgePartScore, type JudgeQuestionScore, type PanelAnswers, type PanelScore } from './scoring'
import { levelText, QUESTION_PANEL_WORDS_VERSION, verdictLabel, type WrittenPoint, type WrittenReport } from './writer'

// Builds the saved report in the judge-owned report shape that every existing
// page, export and ranking already reads: one opinion per judge, with a score
// for each rubric part, the answers behind it, and the judge's comment.
//
// What a report holds besides the scores:
//   - the deck summary: a verdict from the panel score, one headline sentence,
//     the deck's top strengths and concerns, and a fix for each concern (the
//     recommendations). Saved as the report's strengths, concerns and
//     recommendations, and in full in the job's evidence ledger;
//   - per judge: a comment in the judge's voice and that judge's own strengths
//     and concerns, each concern with its fix. Saved as the judge's pros, cons
//     and recommendations, each point under its rubric part, and in full in the
//     judge's raw response.
// Every point carries the answer it rests on and, when the writer found one,
// the deck's own words and slide.

export { QUESTION_PANEL_PIPELINE, QUESTION_PANEL_REPORT_VERSION }

const SCORING = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring
const REPORT = PITCH_DECK_SCORING_CONFIG.jevQuestions.report

function oneDecimal(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10
}

function twoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function toScore(value: number): number {
  return oneDecimal(scoreFromShare(value))
}

function verdict(score: number | null): 'yes' | 'borderline' | 'no' | null {
  if (score === null) return null
  if (score >= SCORING.backItScore) return 'yes'
  if (score >= SCORING.borderlineScore) return 'borderline'
  return 'no'
}

/**
 * One strength or concern of the report. Code picked it from one of Jev's
 * answers (points.ts); the words are DeepSeek's, or the plain answer when the
 * writer had nothing.
 */
export type ReportPoint = {
  questionId: string
  part: string
  kind: PointKind
  /** Points (1 to 10 scale) the answer earned or cost. */
  points: number
  title: string
  detail: string
  /** The deck's own words behind the point, found in its text. */
  quote: string | null
  slide: number | null
  /** Concerns only: what to change in the deck. */
  fix: string | null
  /** Jev's answer, the fact the point rests on. */
  answer: string
  written: boolean
}

function plainFix(questionId: string, answers: PanelAnswers, bank: QuestionBank): string {
  const question = bankQuestion(bank, questionId)
  const answer = answers[questionId]
  const better = answer ? question.levels.slice(answer.option + 1) : question.levels.slice(1)
  return better.length
    ? `${question.label}: aim for "${better[better.length - 1]}"`
    : `${question.label}: add clearer evidence`
}

function reportPoint(pick: PointPick, written: WrittenPoint | null | undefined, answers: PanelAnswers, bank: QuestionBank): ReportPoint {
  const question = bankQuestion(bank, pick.questionId)
  const answer = levelText(pick.questionId, answers, bank)
  return {
    questionId: pick.questionId,
    part: question.part,
    kind: pick.kind,
    points: pick.points,
    title: written?.title || question.label,
    detail: written?.detail || answer,
    quote: written?.quote ?? null,
    slide: written?.slide ?? null,
    fix: pick.kind === 'concern' ? written?.fix || plainFix(pick.questionId, answers, bank) : null,
    answer,
    written: Boolean(written),
  }
}

/** A point as one line for the text lists every report page already shows. */
export function pointText(point: ReportPoint): string {
  if (!point.written) return `${point.title}: ${point.detail}`
  const detail = point.slide ? point.detail.replace(/[.!?]*$/, ` (slide ${point.slide}).`) : point.detail
  return `${point.title}: ${detail}`
}

/**
 * The action plan splits an item at its first ": " into the action and its
 * reason, so the fix's own colons are softened and the reason names the answer.
 */
function actionItem(point: ReportPoint, bank: QuestionBank): string {
  const question = bankQuestion(bank, point.questionId)
  const action = (point.fix || '').replace(/:\s/g, ' - ')
  return `${action}: ${question.label}: the deck shows "${point.answer}"`
}

export type DeckReport = {
  /** From the panel score: Strong at the back-it score, Promising at the borderline score, else Early. */
  verdict: 'Strong' | 'Promising' | 'Early'
  panelScore: number
  backers: number
  judges: number
  /** One sentence from the writer: what is strongest and what most holds the deck back. */
  headline: string | null
  strengths: ReportPoint[]
  /** The summary's concerns, most costly first, each with its fix. */
  concerns: ReportPoint[]
  /** The next most costly answers: the report shows only their fixes. */
  moreFixes: ReportPoint[]
}

export type JudgeReport = { comment: string; strengths: ReportPoint[]; concerns: ReportPoint[] }

function fallbackComment(judge: PanelJudge, overall: number, questions: JudgeQuestionScore[], answers: PanelAnswers, bank: QuestionBank): string {
  const own = questions.filter((question) => question.kind === 'own').sort((left, right) => right.value - left.value)
  const best = own[0]
  const worst = own[own.length - 1]
  const note = (question: JudgeQuestionScore) => `${bankQuestion(bank, question.questionId).label}: ${levelText(question.questionId, answers, bank)}`
  const parts = [`${judge.key} scores the deck ${oneDecimal(overall).toFixed(1)}/10.`]
  if (best) parts.push(`Strongest of ${judge.key}'s own questions: ${note(best)}.`)
  if (worst && worst !== best) parts.push(`Weakest: ${note(worst)}.`)
  return parts.join(' ')
}

function partTake(judge: Judge, panelJudge: PanelJudge, part: JudgePartScore, bank: QuestionBank): string {
  const name = bankPartName(bank, part.part)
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
  picks: ReportPicks
  words: WrittenReport | null
  evaluationDepth: EvaluationDepth
  bank?: QuestionBank
}): { reviewerEvaluations: ReviewerEvaluationResult[]; summary: EvaluationReportSummary; deck: DeckReport; judgeReports: Record<string, JudgeReport> } {
  const bank = input.bank ?? DEFAULT_QUESTION_BANK
  const points = (picks: PointPick[], written: Array<WrittenPoint | null> | undefined) =>
    picks.map((pick, index) => reportPoint(pick, written?.[index], input.answers, bank))
  const backers = input.score.judges.filter((judge) => oneDecimal(judge.overall) >= SCORING.backItScore).length
  const deckConcerns = points(input.picks.deck.concerns, input.words?.concerns)
  const deck: DeckReport = {
    verdict: verdictLabel(input.score.panel),
    panelScore: twoDecimals(input.score.panel),
    backers,
    judges: input.score.judges.length,
    headline: input.words?.headline || null,
    strengths: points(input.picks.deck.strengths, input.words?.strengths),
    concerns: deckConcerns.slice(0, REPORT.deckConcerns),
    moreFixes: deckConcerns.slice(REPORT.deckConcerns),
  }
  const judgeReports: Record<string, JudgeReport> = {}

  const reviewerEvaluations = input.judges.map((judge, index): ReviewerEvaluationResult => {
    const panelJudge = input.panelJudges[index]
    const scored = input.score.judges.find((item) => item.judgeId === panelJudge?.judgeId)
    if (!panelJudge || !scored || panelJudge.judgeId !== judge.judge_id) throw new Error(`No question panel score for judge ${judge.judge_id}`)
    const allQuestions = scored.parts.flatMap((part) => part.questions)
    const picks = input.picks.judges[panelJudge.key] ?? { strengths: [], concerns: [] }
    const written = input.words?.judges[panelJudge.key]
    const own: JudgeReport = {
      comment: written?.comment || fallbackComment(panelJudge, scored.overall, allQuestions, input.answers, bank),
      strengths: points(picks.strengths, written?.strengths),
      concerns: points(picks.concerns, written?.concerns),
    }
    judgeReports[panelJudge.key] = own

    const rubricEvaluations = scored.parts
      .filter((part) => part.weight > 0)
      .map((part): ReviewerRubricEvaluationResult => {
        const score = part.score === null ? null : oneDecimal(part.score)
        const labels = part.questions.map((question) => bankQuestion(bank, question.questionId).label)
        const inPart = (point: ReportPoint) => point.part === part.part
        return {
          rubric_id: part.part,
          rubric_name: bankPartName(bank, part.part),
          run_mode: input.evaluationDepth,
          overall_score: score,
          recommendation: verdict(score),
          // Each of the judge's points sits under its own part only, so nothing repeats.
          strengths: own.strengths.filter(inPart).map(pointText),
          concerns: own.concerns.filter(inPart).map(pointText),
          recommendations: own.concerns.filter(inPart).map((point) => actionItem(point, bank)),
          judge_specific_take: partTake(judge, panelJudge, part, bank),
          visual_grounding: null,
          criterion_scores: Object.fromEntries(part.questions.map((question, position) => [labels[position], toScore(question.value)])),
          criterion_reasoning: Object.fromEntries(part.questions.map((question, position) => [labels[position], levelText(question.questionId, input.answers, bank)])),
          slide_references: [...own.strengths, ...own.concerns]
            .filter((point) => inPart(point) && point.slide !== null)
            .map((point) => ({ slide_number: point.slide as number, reason: point.title })),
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
              label: bankQuestion(bank, question.questionId).label,
              kind: question.kind,
              importance: question.importance,
              share: question.share,
              value: question.value,
              answer: levelText(question.questionId, input.answers, bank),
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
      comments: own.comment,
      rejection_reasons: [],
      pros: own.strengths.map(pointText),
      cons: own.concerns.map(pointText),
      recommendations: own.concerns.map((point) => point.fix || '').filter(Boolean),
      prompt_used: bank.version,
      raw_response: {
        pipeline: QUESTION_PANEL_PIPELINE,
        report_contract_version: QUESTION_PANEL_REPORT_VERSION,
        words_version: QUESTION_PANEL_WORDS_VERSION,
        aggregation: 'none',
        scoring_method: 'jev-questions',
        judge_key: panelJudge.key,
        lens: panelJudge.lens,
        overall: scored.overall,
        part_weights: Object.fromEntries(scored.parts.map((part) => [part.part, part.weight])),
        panel_score: input.score.panel,
        comment_written_by_model: Boolean(written?.comment),
        points: { strengths: own.strengths, concerns: own.concerns },
      },
      rubric_evaluations: rubricEvaluations,
    }
  })

  const passCount = reviewerEvaluations.filter((evaluation) => evaluation.pass_fail).length
  const reviewerCount = reviewerEvaluations.length
  const criteriaAverages = Object.fromEntries(bank.parts.flatMap(({ id }) => {
    const scores = input.score.judges
      .flatMap((judge) => judge.parts.filter((part) => part.part === id && part.weight > 0 && part.score !== null))
      .map((part) => part.score as number)
    return scores.length ? [[id, oneDecimal(scores.reduce((sum, value) => sum + value, 0) / scores.length)]] : []
  }))

  return {
    reviewerEvaluations,
    deck,
    judgeReports,
    summary: {
      // The panel score: the mean of the judges' overall scores. Decks rank by it.
      average_score: twoDecimals(input.score.panel),
      pass_count: passCount,
      reviewer_count: reviewerCount,
      pass_rate: reviewerCount ? Math.round((passCount / reviewerCount) * 100) : 0,
      // Judge-owned reports publish no panel decision, as before.
      decision: 'partial',
      criteria_averages: criteriaAverages,
      strengths: deck.strengths.map(pointText),
      concerns: deck.concerns.map(pointText),
      recommendations: [...deck.concerns, ...deck.moreFixes].map((point) => point.fix || ''),
    },
  }
}
