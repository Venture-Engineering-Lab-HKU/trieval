import { FACT_SHEET_LAB_CONFIG } from '@/lib/evaluation-agent/fact-sheet/config'
import { FACT_JUDGES } from '@/lib/evaluation-agent/fact-sheet/judges'
import { FACT_QUESTIONS, FACT_SECTIONS, OPTION_LETTERS, type FactSectionId } from '@/lib/evaluation-agent/fact-sheet/questions'
import type {
  FactAgreement,
  FactJudgeLabResult,
  FactReaderId,
  FactRecommendation,
  FactResult,
  FactSectionRun,
  JudgeVerdict,
} from '@/lib/evaluation-agent/fact-sheet/types'

export type { FactJudgeLabConfig, FactJudgeLabResult } from '@/lib/evaluation-agent/fact-sheet/types'

export const FACT_JUDGE_LAB_ENDPOINT = '/api/admin/fact-sheet-judges'
export const FACT_JUDGE_LAB_SECTIONS_PER_RUN = FACT_SECTIONS.length
// Shown until the server's own settings arrive.
export const FACT_JUDGE_LAB_DEFAULT_RUNS: number = FACT_SHEET_LAB_CONFIG.runs.default
export const FACT_JUDGE_LAB_DEFAULT_PDF_BYTES: number = FACT_SHEET_LAB_CONFIG.input.maxPdfBytes
export const FACT_JUDGE_LAB_DEFAULT_MIN_TEXT: number = FACT_SHEET_LAB_CONFIG.input.minDeckCharacters

export type FactJudgeLabTone = 'success' | 'warning' | 'danger' | 'muted'

export const FACT_JUDGE_LAB_TONES: Record<FactJudgeLabTone, string> = {
  success: 'border-border bg-success-surface text-success',
  warning: 'border-border bg-warning/20 text-warning-foreground',
  danger: 'border-border bg-danger-surface text-destructive',
  muted: 'border-border bg-muted/40 text-muted-foreground',
}

export function readerName(reader: FactReaderId): string {
  return FACT_SHEET_LAB_CONFIG.readers[reader]?.name ?? reader
}

export function formatScore(value: number | null | undefined): string {
  return typeof value === 'number' ? value.toFixed(1) : '—'
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}

export function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000))
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

export function formatMegabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function optionLetter(option: number | null): string {
  return option === null ? '—' : OPTION_LETTERS[option] ?? '?'
}

export const AGREEMENT_LABELS: Record<FactAgreement, string> = {
  agreed: 'Agreed',
  disputed: 'Disputed',
  single: 'One reader',
  missing: 'No answer',
}

const AGREEMENT_TONES: Record<FactAgreement, FactJudgeLabTone> = {
  agreed: 'success',
  disputed: 'warning',
  single: 'muted',
  missing: 'danger',
}

export function agreementTone(agreement: FactAgreement): FactJudgeLabTone {
  return AGREEMENT_TONES[agreement]
}

export function verdictLabel(verdict: JudgeVerdict): string {
  if (verdict.backs === null) return 'No score'
  return verdict.backs ? 'Backs' : 'Does not back'
}

export function verdictTone(verdict: JudgeVerdict): FactJudgeLabTone {
  if (verdict.backs === null) return 'danger'
  return verdict.backs ? 'success' : 'muted'
}

export function confidenceLabel(confidence: number): string {
  if (confidence >= 0.8) return 'High'
  if (confidence >= 0.6) return 'Medium'
  return 'Low'
}

export function confidenceTone(confidence: number): FactJudgeLabTone {
  if (confidence >= 0.8) return 'success'
  if (confidence >= 0.6) return 'warning'
  return 'danger'
}

/** Jev's most likely letter and its own confidence, for example "C · 62%". */
export function jevLetter(fact: FactResult): string {
  if (!fact.jev) return '—'
  return fact.jev.confidence === null ? optionLetter(fact.jev.option) : `${optionLetter(fact.jev.option)} · ${formatPercent(fact.jev.confidence)}`
}

/** Final letter of each run for one reader, for example "C C B". */
export function voteLetters(fact: FactResult, reader: FactReaderId): string {
  const vote = fact.votes.find((item) => item.reader === reader)
  return vote && vote.runs.length ? vote.runs.map(optionLetter).join(' ') : '—'
}

export function quotesVerifiedShare(result: FactJudgeLabResult): number | null {
  const { quotesChecked, quotesMissed } = result.sheet.stats
  return quotesChecked > 0 ? (quotesChecked - quotesMissed) / quotesChecked : null
}

export function backingCount(result: FactJudgeLabResult): number {
  return result.verdicts.filter((verdict) => verdict.backs).length
}

/** Highest score first; judges without a score last. */
export function rankedVerdicts(result: FactJudgeLabResult): JudgeVerdict[] {
  return [...result.verdicts].sort((left, right) => (right.score ?? -1) - (left.score ?? -1))
}

export function factsBySection(result: FactJudgeLabResult): Array<{ id: FactSectionId; name: string; score: number | null; facts: FactResult[] }> {
  return result.sheet.sections.map((section) => ({
    ...section,
    facts: result.sheet.facts.filter((fact) => fact.section === section.id),
  }))
}

export function failedCalls(result: FactJudgeLabResult): FactSectionRun[] {
  return result.runs.filter((run) => !run.ok)
}

export function sectionName(section: FactSectionId): string {
  return FACT_SECTIONS.find((item) => item.id === section)?.name ?? section
}

const QUESTION_LABELS = new Map(FACT_QUESTIONS.map((question) => [question.id, question.label]))

function labels(ids: string[]): string[] {
  return ids.map((id) => QUESTION_LABELS.get(id) ?? id)
}

export type FactJudgeSettingsRow = {
  id: string
  name: string
  role: string
  backingBar: number
  dealBreakers: string[]
  important: string[]
}

/** The judges as the settings they are: no prompt, only weights and a bar. */
export function judgeSettingsRows(): FactJudgeSettingsRow[] {
  return FACT_JUDGES.map((judge) => ({
    id: judge.id,
    name: judge.name,
    role: judge.role,
    backingBar: judge.backingBar,
    dealBreakers: labels(judge.dealBreakers),
    important: labels(Object.keys(judge.weights).filter((id) => judge.weights[id] === 3)),
  }))
}

/** Reader calls, plus Jev's single call when it is set up and the recommendation call. */
export function plannedCalls(readerCount: number, runs: number, tieBreaker = false, recommendations = false): number {
  return readerCount * runs * FACT_JUDGE_LAB_SECTIONS_PER_RUN + (tieBreaker ? 1 : 0) + (recommendations ? 1 : 0)
}

/** For example "Traction · about 0.8 points per judge · critical for 8 judges". */
export function recommendationMeta(item: FactRecommendation): string {
  const critical = item.criticalFor.length
  return [
    item.label,
    `about ${item.pointsLost.toFixed(1)} points per judge`,
    critical ? `critical for ${critical} ${critical === 1 ? 'judge' : 'judges'}` : null,
  ].filter(Boolean).join(' · ')
}
