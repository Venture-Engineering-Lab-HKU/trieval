import type { Judge } from '@/lib/types'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import type { EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult } from '../types'
import { jevReader, shortMessage, type DeckMaterial, type JevReader } from './jev'
import { QUESTION_PANEL_BANK_VERSION } from './questions'
import { buildQuestionPanelReport, QUESTION_PANEL_REPORT_VERSION } from './report'
import { panelJudgesFor, questionIdsFor, scorePanel } from './scoring'
import { buildWriterPrompt, deepSeekWriter, type PanelWriter, type WrittenWords } from './writer'

// The 'jev-questions' scoring method, end to end, for one deck:
//   1. Jev reads the deck once (text + slide images) and answers the shared
//      questions and every selected judge's own questions.
//   2. Code scores each judge per rubric part and overall (scoring.ts).
//   3. DeepSeek writes each judge's comment and the recommendations. Optional:
//      when it fails or has no key, the report keeps the scores and shows
//      plain answers instead.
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
}): Promise<QuestionPanelRun> {
  const reader = input.reader ?? jevReader
  const writer = input.writer === undefined ? deepSeekWriter : input.writer
  const panelJudges = panelJudgesFor(input.judges.map((judge) => judge.judge_id))
  const questionIds = questionIdsFor(panelJudges)

  const reading = await reader.read(input.material, questionIds)
  const score = scorePanel(panelJudges, reading.answers)

  let words: WrittenWords | null = null
  let writerLedger: Record<string, unknown>
  if (!writer) {
    writerLedger = { skipped: 'No writer configured.' }
  } else if (!writer.configured()) {
    writerLedger = { skipped: PITCH_DECK_SCORING_CONFIG.jevQuestions.writer.enabled ? `${writer.envKey} is not set.` : 'Turned off in scoring-config.ts.' }
  } else {
    const prompt = buildWriterPrompt({ deckText: input.material.text, judges: panelJudges, score, answers: reading.answers })
    try {
      const written = await writer.write(prompt, panelJudges.map((judge) => judge.key), score.weakest.length)
      words = { comments: written.comments, recommendations: written.recommendations }
      writerLedger = {
        model: written.model,
        usage: written.usage,
        comments_written: Object.keys(written.comments).length,
        recommendations_written: written.recommendations.filter(Boolean).length,
      }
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
    words,
    evaluationDepth: input.evaluationDepth,
  })

  return {
    reviewerEvaluations: report.reviewerEvaluations,
    summary: report.summary,
    ledger: {
      scoring_method: 'jev-questions',
      report_contract_version: QUESTION_PANEL_REPORT_VERSION,
      question_bank_version: QUESTION_PANEL_BANK_VERSION,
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
      recommendations: report.recommendations,
      writer: writerLedger,
    },
  }
}
