import type { FactSectionId } from './questions'

export type FactReaderId = 'claude' | 'deepseek'

export type TokenUsage = { inputTokens: number; outputTokens: number }

/** One answer to one question from one reading call. Options count from 0 (worst). */
export type FactRunAnswer = {
  /** Option the model picked; null when it gave no valid option. */
  option: number | null
  quote: string
  /** The quote was found in the deck text. Option 0 needs no quote. */
  quoteFound: boolean
  /** Option after the quote check: one step lower when the quote was not found. */
  final: number | null
}

/** One reading call: one reader, one run, one section of questions. */
export type FactSectionRun = {
  reader: FactReaderId
  model: string
  run: number
  section: FactSectionId
  ok: boolean
  error: string | null
  answers: Record<string, FactRunAnswer>
  usage: TokenUsage | null
  attempts: number
  durationMs: number
}

/** Jev's reading of one question. Options count from 0 (worst). */
export type JevAnswer = {
  /** Most likely option; a tie goes to the lower one. */
  option: number
  /** Probability-weighted option, from 0 to optionCount - 1. */
  expected: number
  /** Jev's own confidence, 0 to 1, when it sent one. */
  confidence: number | null
  /** Probability of each option, worst first. */
  probabilities: number[]
}

/** The tie-breaker's one call for the whole deck. */
export type JevReading = {
  ok: boolean
  model: string
  error: string | null
  answers: Record<string, JevAnswer>
  usage: TokenUsage | null
  attempts: number
  durationMs: number
}

/**
 * agreed: every reader gave the same answer.
 * disputed: readers differ; Jev picks between their answers, or the lower one is kept.
 * single: only one reader answered (the other failed).
 * missing: nobody answered; the fact is left out of scores.
 */
export type FactAgreement = 'agreed' | 'disputed' | 'single' | 'missing'

export type FactReaderVote = {
  reader: FactReaderId
  /** Final option from each successful run, in run order. */
  runs: number[]
  /** Lower median of the runs; null when the reader has no answer. */
  value: number | null
}

export type FactResult = {
  id: string
  section: FactSectionId
  label: string
  optionCount: number
  value: number | null
  answer: string | null
  /** value / (optionCount - 1), so 0 is the worst option and 1 the best. */
  fraction: number | null
  agreement: FactAgreement
  /** How a disputed fact was settled: Jev picked a reader's answer, or the lower answer was kept. */
  settledBy: 'jev' | 'lower' | null
  /** Jev's own reading of the fact; null when Jev did not run or skipped it. */
  jev: JevAnswer | null
  /** Every run of every reader picked option 0, across at least two runs. */
  surelyAbsent: boolean
  /** A verified deck quote that supports the kept answer. */
  quote: string | null
  votes: FactReaderVote[]
  quotesChecked: number
  quotesMissed: number
}

export type FactSheetStats = {
  facts: number
  agreed: number
  disputed: number
  single: number
  missing: number
  settledByJev: number
  surelyAbsent: number
  quotesChecked: number
  quotesMissed: number
  calls: number
  failedCalls: number
}

export type FactSheet = {
  version: string
  readers: FactReaderId[]
  runsPerReader: number
  facts: FactResult[]
  /** Neutral section scores (base question weights), 1 to 10. */
  sections: Array<{ id: FactSectionId; name: string; score: number | null }>
  /** Neutral overall score (base question weights), 1 to 10. */
  score: number | null
  /** Jev's own neutral score from its probability-weighted options, 1 to 10; null without Jev. */
  jevScore: number | null
  stats: FactSheetStats
}

export type FactJudge = {
  id: string
  name: string
  role: string
  strictness: number
  riskTolerance: number
  /** Weight per fact: 9 critical, 3 important, 1 minor, 0 ignored. */
  weights: Record<string, number>
  /** Critical facts. If one is surely absent the score is capped. */
  dealBreakers: string[]
  /** Score the judge needs to back the deck, 1 to 10. */
  backingBar: number
}

export type JudgeFactNote = { id: string; label: string; answer: string }

export type JudgeVerdict = {
  judgeId: string
  name: string
  role: string
  /** 1 to 10 after any deal-breaker cap; null when no weighted fact was answered. */
  score: number | null
  uncappedScore: number | null
  /** Deal-breakers that fired: critical facts every reading said are absent. */
  dealBreakers: Array<{ id: string; label: string }>
  backingBar: number
  backs: boolean | null
  /** Share of the judge's weight that sits on facts both readers agreed on, 0 to 1. */
  confidence: number
  /** Share of the judge's weight on facts nobody answered, 0 to 1. */
  missingWeight: number
  strengths: JudgeFactNote[]
  gaps: JudgeFactNote[]
}

export type FactReaderSummary = {
  id: FactReaderId
  name: string
  model: string
  calls: number
  failedCalls: number
  inputTokens: number
  outputTokens: number
}

export type JevSummary = {
  name: string
  model: string
  ok: boolean
  error: string | null
  attempts: number
  inputTokens: number
  outputTokens: number
  durationMs: number
}

export type FactRecommendation = {
  factId: string
  label: string
  title: string
  action: string
  /** Score points the fact costs the average judge, on the 1 to 10 scale. */
  pointsLost: number
  /** Judges for whom the fact is critical (weight 9). */
  criticalFor: string[]
}

/** The writer's one call after scoring. */
export type FactRecommendations = {
  writer: string
  model: string
  ok: boolean
  error: string | null
  items: FactRecommendation[]
  usage: TokenUsage | null
  attempts: number
  durationMs: number
}

export type FactJudgeLabInput = {
  source: 'pdf' | 'text'
  name: string | null
  pages: number | null
  characters: number
  usedCharacters: number
  truncated: boolean
}

export type FactJudgeLabResult = {
  version: string
  createdAt: string
  input: FactJudgeLabInput
  readers: FactReaderSummary[]
  /** The tie-breaker's call; null when Jev was not set up. */
  jev: JevSummary | null
  runsPerReader: number
  sheet: FactSheet
  verdicts: JudgeVerdict[]
  /** Null when no writer ran: none was passed, or no fact lost points. */
  recommendations: FactRecommendations | null
  runs: FactSectionRun[]
  durationMs: number
  warnings: string[]
}

export type FactJudgeLabConfig = {
  ok: true
  version: string
  readers: Array<{ id: FactReaderId; name: string; model: string; envKey: string; configured: boolean }>
  /** Optional: runs need only the readers' keys. */
  tieBreaker: { name: string; model: string; envKey: string; configured: boolean }
  /** The reader that writes recommendations after scoring. */
  recommendationWriter: { name: string; model: string } | null
  runOptions: number[]
  defaultRuns: number
  maxPdfBytes: number
  textLimit: number
  minTextCharacters: number
}
