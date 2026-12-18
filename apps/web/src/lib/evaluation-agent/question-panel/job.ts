import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import type { EvaluationDepth } from '../types'
import { QuestionPanelError, type DeckMaterial } from './jev'
import { imageMaterial, pdfMaterial, textMaterial, withSubmitterNotes } from './material'
import { PANEL_PARTS, QUESTION_PANEL_BANK_VERSION } from './questions'
import { QUESTION_PANEL_REPORT_VERSION } from './report'

// How the job runner uses the 'jev-questions' method: what a new job records
// about it, and how a job's uploaded material becomes what Jev reads.

const METHOD = PITCH_DECK_SCORING_CONFIG.jevQuestions

/** Recorded on the job (and its profile snapshot) in place of the previous template. */
export const QUESTION_PANEL_TEMPLATE = {
  id: 'pitch-deck',
  version: 'pitch-deck-template-jev-questions-v1',
  name: 'Pitch Deck',
  judgeIds: [...DEFAULT_PITCH_DECK_JUDGE_IDS],
  rubricParts: PANEL_PARTS.map((part) => part.id),
  questionBank: QUESTION_PANEL_BANK_VERSION,
  aggregation: 'none' as const,
  scoreDisplay: {
    mode: 'decimal_10' as const,
    minimum: 1,
    maximum: 10,
    decimals: 1,
  },
}

export function questionPanelModelSnapshot(input: {
  evaluationDepth: EvaluationDepth
  configuredReviewerProvider?: string | null
}): Record<string, unknown> {
  return {
    report_contract_version: QUESTION_PANEL_REPORT_VERSION,
    aggregation: 'none',
    scoring_method: 'jev-questions',
    evaluation_template: QUESTION_PANEL_TEMPLATE,
    deck_reader: METHOD.material.slideImages ? 'jev: pdf text + slide images' : 'jev: pdf text',
    configured_reviewer_provider: input.configuredReviewerProvider ?? null,
    reviewer_engine: 'jev-questions',
    evaluation_depth: input.evaluationDepth,
    reviewer_provider: 'typesafe-jev',
    reviewer: METHOD.reader.model,
    writer: METHOD.writer.enabled ? METHOD.writer.model : null,
    question_bank_version: QUESTION_PANEL_BANK_VERSION,
    // Leaderboards rank only reports made on the current scale.
    scoring_scale: METHOD.scoring.scaleVersion,
    score_max: 10,
  }
}

/** True for jobs that started under the 'jev-questions' method. Older jobs carry no method and keep theirs. */
export function isQuestionPanelSnapshot(snapshot: unknown): boolean {
  return Boolean(snapshot && typeof snapshot === 'object' && (snapshot as Record<string, unknown>).scoring_method === 'jev-questions')
}

/** The job's material as Jev reads it: a PDF's text and slides, one image, or a video pitch's text. */
export async function questionPanelMaterial(input: {
  mimeType?: string | null
  bytes?: Uint8Array
  text?: string | null
  /** The submitter's "Context notes" (evaluation_jobs.user_notes). */
  submitterNotes?: string | null
}): Promise<DeckMaterial> {
  if (input.bytes && input.mimeType === 'application/pdf') return withSubmitterNotes(await pdfMaterial(input.bytes), input.submitterNotes)
  if (input.bytes && input.mimeType?.startsWith('image/')) return withSubmitterNotes(imageMaterial(input.bytes, input.mimeType), input.submitterNotes)
  if (input.text?.trim()) return withSubmitterNotes(textMaterial(input.text), input.submitterNotes)
  throw new QuestionPanelError('No readable material was found for this submission.')
}
