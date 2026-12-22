import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import type { EvaluationDepth } from '../types'
import { QuestionPanelError, type DeckMaterial } from './jev'
import { PPTX_MIME_TYPE, isLegacyPpt, isPdf, isZip } from '@/lib/media/pptx'
import { imageMaterial, pdfMaterial, pptxMaterial, textMaterial, withSubmitterNotes } from './material'
import type { QuestionBank } from './bank'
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

/** A template's panel as a job records it; its bank version is filled in once the bank is written. */
export type PanelTemplateInfo = { id: string; name: string }

function templateRecord(template: PanelTemplateInfo, bank?: QuestionBank) {
  return {
    ...QUESTION_PANEL_TEMPLATE,
    id: template.id,
    version: bank?.version ?? 'template',
    name: template.name,
    judgeIds: bank ? bank.judges.map((judge) => judge.judgeId) : [],
    rubricParts: bank ? bank.parts.map((part) => part.id) : [],
    parts: bank ? bank.parts.map((part) => ({ id: part.id, name: part.name, weight: part.weight ?? null })) : [],
    questionBank: bank?.version ?? 'template',
  }
}

export function questionPanelModelSnapshot(input: {
  evaluationDepth: EvaluationDepth
  /** Set for a template's panel; the default Pitch Deck panel leaves it out. */
  template?: PanelTemplateInfo | null
}): Record<string, unknown> {
  return {
    report_contract_version: QUESTION_PANEL_REPORT_VERSION,
    aggregation: 'none',
    scoring_method: 'jev-questions',
    evaluation_template: input.template ? templateRecord(input.template) : QUESTION_PANEL_TEMPLATE,
    deck_reader: METHOD.material.slideImages ? 'jev: pdf text + slide images' : 'jev: pdf text',
    reviewer_engine: 'jev-questions',
    evaluation_depth: input.evaluationDepth,
    reviewer_provider: 'typesafe-jev',
    reviewer: METHOD.reader.model,
    writer: METHOD.writer.enabled ? METHOD.writer.model : null,
    question_bank_version: input.template ? 'template' : QUESTION_PANEL_BANK_VERSION,
    // Leaderboards rank only reports made on the current scale.
    scoring_scale: METHOD.scoring.scaleVersion,
    score_max: 10,
  }
}

/** The model snapshot once a template's bank is written: its version and parts, for reports and leaderboards. */
export function withTemplateBank(snapshot: Record<string, unknown> | undefined, bank: QuestionBank, template: PanelTemplateInfo): Record<string, unknown> {
  return {
    ...(snapshot ?? {}),
    scoring_method: 'jev-questions',
    report_contract_version: QUESTION_PANEL_REPORT_VERSION,
    aggregation: 'none',
    evaluation_template: templateRecord(template, bank),
    question_bank_version: bank.version,
  }
}

/** True for jobs that started under the 'jev-questions' method. Older jobs carry no method and keep theirs. */
export function isQuestionPanelSnapshot(snapshot: unknown): boolean {
  return Boolean(snapshot && typeof snapshot === 'object' && (snapshot as Record<string, unknown>).scoring_method === 'jev-questions')
}

/** The job's material as Jev reads it: a PDF's text and slides, a PowerPoint deck's text and pictures, one image, or a video pitch's text. */
export async function questionPanelMaterial(input: {
  mimeType?: string | null
  bytes?: Uint8Array
  text?: string | null
  /** The submitter's "Context notes" (evaluation_jobs.user_notes). */
  submitterNotes?: string | null
}): Promise<DeckMaterial> {
  // The bytes decide between a PDF and a PowerPoint deck: an address without
  // ".pptx" (a Drive import, a renamed file) must not send a zip to the PDF reader.
  const document = input.mimeType === 'application/pdf' || input.mimeType === PPTX_MIME_TYPE
  if (input.bytes && document && (isZip(input.bytes) || isLegacyPpt(input.bytes) || (input.mimeType === PPTX_MIME_TYPE && !isPdf(input.bytes)))) {
    return withSubmitterNotes(await pptxMaterial(input.bytes), input.submitterNotes)
  }
  if (input.bytes && document) return withSubmitterNotes(await pdfMaterial(input.bytes), input.submitterNotes)
  if (input.bytes && input.mimeType?.startsWith('image/')) return withSubmitterNotes(await imageMaterial(input.bytes, input.mimeType), input.submitterNotes)
  if (input.text?.trim()) return withSubmitterNotes(textMaterial(input.text), input.submitterNotes)
  throw new QuestionPanelError('No readable material was found for this submission.')
}
