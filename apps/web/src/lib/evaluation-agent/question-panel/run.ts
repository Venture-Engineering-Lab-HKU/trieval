import type { Judge } from '@/lib/types'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import type { EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult } from '../types'
import { DEFAULT_QUESTION_BANK, type QuestionBank } from './bank'
import { jevReader, shortMessage, type DeckMaterial, type JevReader } from './jev'
import { pickReportPoints } from './points'
import { buildQuestionPanelReport, QUESTION_PANEL_REPORT_VERSION } from './report'
import { PANEL_SCALE, panelJudgesFor, questionIdsFor, scorePanel } from './scoring'
import { deepSeekWriter, writeReport, type PanelWriter, type WrittenReport } from './writer'

// The 'jev-questions' scoring method, end to end, for one deck:
//   1. Jev reads the deck once (text + slide images) and answers the shared
//      questions and every selected judge's own questions.
//   2. Code scores each judge per rubric part and overall (scoring.ts).
//   3. Code picks the report's points from the answers (points.ts): the deck's
//      top strengths and concerns, and each judge's own.
//   4. DeepSeek words each point from the deck, with a fix for each concern,
//      plus the verdict line and each judge's comment. Optional: when it fails
//      or has no key, the report keeps the scores and shows plain answers.
// Nothing here touches the database; the job runner saves the result.

export type QuestionPanelRun = {
  reviewerEvaluations: ReviewerEvaluationResult[]
  summary: EvaluationReportSummary
  /** Everything needed to audit or re-score the run, saved with the job's evidence. */
  ledger: Record<string, unknown>
}

export async function runQuestionPanel(input: {
  judges: Judge[]
  material: DeckMaterial
  evaluationDepth: EvaluationDepth
  reader?: JevReader
  writer?: PanelWriter | null
  /** The default bank unless the job's template wrote its own (template-bank.ts). */
  bank?: QuestionBank
}): Promise<QuestionPanelRun> {
  const reader = input.reader ?? jevReader
  const writer = input.writer === undefined ? deepSeekWriter : input.writer
  const bank = input.bank ?? DEFAULT_QUESTION_BANK
  const panelJudges = panelJudgesFor(input.judges.map((judge) => judge.judge_id), bank)
  const questionIds = questionIdsFor(panelJudges, PANEL_SCALE, bank)

  const reading = await reader.read(input.material, questionIds, bank)
  const score = scorePanel(panelJudges, reading.answers, PANEL_SCALE, bank)

  const picks = pickReportPoints({ judges: panelJudges, score, answers: reading.answers, bank })

  let words: WrittenReport | null = null
  let writerLedger: Record<string, unknown>
  if (!writer) {
    writerLedger = { skipped: 'No writer configured.' }
  } else if (!writer.configured()) {
    writerLedger = { skipped: PITCH_DECK_SCORING_CONFIG.jevQuestions.writer.enabled ? `${writer.envKey} is not set.` : 'Turned off in scoring-config.ts.' }
  } else {
    try {
      const written = await writeReport(writer, { deckText: input.material.text, judges: panelJudges, score, answers: reading.answers, picks, bank })
      words = written.words
      writerLedger = written.ledger
    } catch (error) {
      // The words are optional: scores never depend on them.
      writerLedger = { model: writer.model, error: shortMessage(error) }
      console.warn('[question-panel] Writer failed; keeping the scores with plain answers.', shortMessage(error))
    }
  }

  const report = buildQuestionPanelReport({
    judges: input.judges,
    panelJudges,
    score,
    answers: reading.answers,
    picks,
    words,
    evaluationDepth: input.evaluationDepth,
    bank,
  })

  return {
    reviewerEvaluations: report.reviewerEvaluations,
    summary: report.summary,
    ledger: {
      scoring_method: 'jev-questions',
      report_contract_version: QUESTION_PANEL_REPORT_VERSION,
      question_bank_version: bank.version,
      reader: {
        name: reader.name,
        model: reader.model,
        served_model: reading.model,
        usage: reading.usage,
        attempts: reading.attempts,
        questions: questionIds.length,
        refused: reading.refused,
        text_characters: input.material.text.length,
        slide_images: input.material.slides.length,
        page_count: input.material.pageCount,
        notes: input.material.notes,
      },
      answers: reading.answers,
      scores: {
        scale: { version: PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.scaleVersion, curve: PANEL_SCALE.curve, left_out: PANEL_SCALE.leaveOut },
        panel: score.panel,
        judges: score.judges.map((judge) => ({
          judge_id: judge.judgeId,
          key: judge.key,
          overall: judge.overall,
          parts: Object.fromEntries(judge.parts.map((part) => [part.part, { score: part.score, weight: part.weight }])),
        })),
        weakest: score.weakest,
        unanswered: score.unanswered,
      },
      // The report's words in full, for pages that show the deck summary.
      report: { deck: report.deck, judges: report.judgeReports },
      writer: writerLedger,
    },
  }
}
