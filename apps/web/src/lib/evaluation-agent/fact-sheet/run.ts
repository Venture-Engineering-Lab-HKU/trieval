import { detectPromptInjectionSignals } from '../prompt-security'
import { FACT_SHEET_LAB_CONFIG } from './config'
import { buildFactSheet } from './consensus'
import { FACT_JUDGES } from './judges'
import {
  buildSectionPrompt,
  FACT_SECTION_IDS,
  parseSectionAnswers,
  sectionSchema,
  type ParsedAnswer,
} from './prompt'
import type { JevTieBreaker } from './jev'
import { FACT_SHEET_VERSION, type FactSectionId } from './questions'
import { normalizeForQuote, quoteFound } from './quote-check'
import { FACT_SHEET_READERS, type FactReader, type FactReaderError } from './readers'
import {
  buildRecommendationPrompt,
  parseRecommendations,
  recommendationSchema,
  recommendationTargets,
  type RecommendationTarget,
} from './recommendations'
import { judgeVerdict } from './scoring'
import type {
  FactJudgeLabResult,
  FactReaderSummary,
  FactRecommendations,
  FactRunAnswer,
  FactSectionRun,
  JevReading,
  JevSummary,
  TokenUsage,
} from './types'

// One lab run: every reader answers every section, several times, and Jev, when
// it is set up, reads the deck once, all in parallel. Code then scores every
// judge, and the recommendation writer, when one is passed, words what to fix
// on the facts that cost the most. A failed call is recorded and left out
// rather than failing the whole run, and the run stops starting calls when its
// time budget is spent. Run counts, input limits and call timings are in
// config.ts.

const RUN_OPTIONS: readonly number[] = FACT_SHEET_LAB_CONFIG.runs.options
const LIMITS = FACT_SHEET_LAB_CONFIG.input
const CALLS = FACT_SHEET_LAB_CONFIG.calls

export class FactSheetInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FactSheetInputError'
  }
}

export type PreparedDeckText = { text: string; characters: number; truncated: boolean }

export function prepareDeckText(raw: string): PreparedDeckText {
  const cleaned = raw
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const truncated = cleaned.length > LIMITS.maxDeckCharacters
  return { text: truncated ? cleaned.slice(0, LIMITS.maxDeckCharacters) : cleaned, characters: cleaned.length, truncated }
}

export function normalizeRunCount(value: unknown): number {
  const count = Number(value)
  return RUN_OPTIONS.includes(count) ? count : FACT_SHEET_LAB_CONFIG.runs.default
}

export function checkQuotes(parsed: Record<string, ParsedAnswer>, normalizedDeckText: string): Record<string, FactRunAnswer> {
  return Object.fromEntries(Object.entries(parsed).map(([questionId, answer]): [string, FactRunAnswer] => {
    if (answer.option === null) return [questionId, { option: null, quote: answer.quote, quoteFound: false, final: null }]
    const found = answer.option === 0 || quoteFound(answer.quote, normalizedDeckText)
    return [questionId, {
      option: answer.option,
      quote: answer.quote,
      quoteFound: found,
      final: found ? answer.option : answer.option - 1,
    }]
  }))
}

type Job = { reader: FactReader; run: number; section: FactSectionId }

type RunContext = {
  deckText: string
  normalizedDeckText: string
  deadline: number
  now: () => number
  wait: (milliseconds: number) => Promise<void>
}

type ReaderFailure = { message: string; retryable: boolean; retryAfterMs: number | null }

// Duck-typed rather than instanceof, so errors from another copy of the
// readers module (bundler chunks, test loaders) keep their retry decision.
function readerFailure(error: unknown): ReaderFailure {
  const candidate = error as Partial<FactReaderError> | null
  if (candidate && typeof candidate === 'object' && typeof candidate.retryable === 'boolean') {
    return {
      message: String(candidate.message || 'Reader failed'),
      retryable: candidate.retryable,
      retryAfterMs: typeof candidate.retryAfterMs === 'number' ? candidate.retryAfterMs : null,
    }
  }
  // Unreadable output (FactSheetFormatError) and unknown failures are worth another attempt.
  const message = error instanceof Error ? error.message : String(error)
  return { message: message.slice(0, 200) || 'Unknown error', retryable: true, retryAfterMs: null }
}

type Attempted<T> = { ok: true; value: T; attempts: number } | { ok: false; error: string; attempts: number }

/** Calls until it succeeds, fails in a way not worth retrying, runs out of attempts or the run's time budget is spent. */
async function withAttempts<T>(context: RunContext, timeoutMs: number, call: (timeoutMs: number) => Promise<T>): Promise<Attempted<T>> {
  let attempts = 0
  let lastError = 'The time budget for this run was used up before the call started'
  while (attempts < CALLS.maxAttempts) {
    const remaining = context.deadline - context.now()
    if (remaining < CALLS.minAttemptWindowMs) break
    attempts += 1
    try {
      return { ok: true, value: await call(Math.min(timeoutMs, remaining)), attempts }
    } catch (error) {
      const failure = readerFailure(error)
      lastError = failure.message
      if (!failure.retryable) break
      if (attempts < CALLS.maxAttempts) await context.wait(failure.retryAfterMs ?? CALLS.retryDelayMs * attempts)
    }
  }
  return { ok: false, error: lastError, attempts }
}

async function runJob(job: Job, context: RunContext): Promise<FactSectionRun> {
  const started = context.now()
  const prompt = buildSectionPrompt(context.deckText, job.section)
  const schema = sectionSchema(job.section)
  // Parsing sits inside the attempt, so unreadable output is retried like a failed call.
  const attempt = await withAttempts(context, CALLS.requestTimeoutMs, async (timeoutMs) => {
    const response = await job.reader.read({ prompt, schema, timeoutMs })
    return {
      answers: checkQuotes(parseSectionAnswers(response.value, job.section), context.normalizedDeckText),
      usage: response.usage,
    }
  })
  return {
    reader: job.reader.id,
    model: job.reader.model,
    run: job.run,
    section: job.section,
    ok: attempt.ok,
    error: attempt.ok ? null : attempt.error,
    answers: attempt.ok ? attempt.value.answers : {},
    usage: attempt.ok ? attempt.value.usage : null,
    attempts: attempt.attempts,
    durationMs: context.now() - started,
  }
}

async function runJev(jev: JevTieBreaker, context: RunContext): Promise<JevReading> {
  const started = context.now()
  const attempt = await withAttempts(context, FACT_SHEET_LAB_CONFIG.tieBreaker.requestTimeoutMs, (timeoutMs) => jev.read({ deckText: context.deckText, timeoutMs }))
  return {
    ok: attempt.ok,
    model: attempt.ok ? attempt.value.model : jev.model,
    error: attempt.ok ? null : attempt.error,
    answers: attempt.ok ? attempt.value.answers : {},
    usage: attempt.ok ? attempt.value.usage : null,
    attempts: attempt.attempts,
    durationMs: context.now() - started,
  }
}

async function runPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function lane() {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await worker(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  return results
}

async function runRecommendations(writer: FactReader, targets: RecommendationTarget[], context: RunContext): Promise<FactRecommendations> {
  const started = context.now()
  const prompt = buildRecommendationPrompt(context.deckText, targets)
  const schema = recommendationSchema(targets)
  const attempt = await withAttempts(context, CALLS.requestTimeoutMs, async (timeoutMs) => {
    const response = await writer.read({ prompt, schema, timeoutMs })
    return { items: parseRecommendations(response.value, targets), usage: response.usage }
  })
  return {
    writer: writer.name,
    model: writer.model,
    ok: attempt.ok,
    error: attempt.ok ? null : attempt.error,
    items: attempt.ok ? attempt.value.items : [],
    usage: attempt.ok ? attempt.value.usage : null,
    attempts: attempt.attempts,
    durationMs: context.now() - started,
  }
}

function summarizeJev(jev: JevTieBreaker, reading: JevReading): JevSummary {
  const usage: TokenUsage = reading.usage ?? { inputTokens: 0, outputTokens: 0 }
  return {
    name: jev.name,
    model: reading.model,
    ok: reading.ok,
    error: reading.error,
    attempts: reading.attempts,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    durationMs: reading.durationMs,
  }
}

function summarizeReader(reader: FactReader, runs: FactSectionRun[]): FactReaderSummary {
  const own = runs.filter((run) => run.reader === reader.id)
  return {
    id: reader.id,
    name: reader.name,
    model: reader.model,
    calls: own.length,
    failedCalls: own.filter((run) => !run.ok).length,
    inputTokens: own.reduce((total, run) => total + (run.usage?.inputTokens ?? 0), 0),
    outputTokens: own.reduce((total, run) => total + (run.usage?.outputTokens ?? 0), 0),
  }
}

export function missingReaderKeys(readers: FactReader[] = FACT_SHEET_READERS): string[] {
  return readers.filter((reader) => !reader.configured()).map((reader) => reader.envKey)
}

export type FactSheetRunInput = {
  text: string
  source: 'pdf' | 'text'
  name?: string | null
  pages?: number | null
  runsPerReader?: number
  readers?: FactReader[]
  /** Settles disputed facts when its key is set. Left out, none runs: the route passes Jev. */
  jev?: JevTieBreaker | null
  /** Writes recommendations after scoring. Left out, none are written: the route passes DeepSeek. */
  writer?: FactReader | null
  now?: () => number
  wait?: (milliseconds: number) => Promise<void>
}

export async function runFactSheetJudges(input: FactSheetRunInput): Promise<FactJudgeLabResult> {
  const now = input.now ?? Date.now
  const wait = input.wait ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const readers = input.readers ?? FACT_SHEET_READERS
  const runsPerReader = normalizeRunCount(input.runsPerReader)
  const prepared = prepareDeckText(input.text)
  if (prepared.text.length < LIMITS.minDeckCharacters) {
    throw new FactSheetInputError(
      `The deck needs at least ${LIMITS.minDeckCharacters} characters of text; found ${prepared.text.length}. A scanned PDF has no text to read, so paste the text instead.`,
    )
  }
  const missing = missingReaderKeys(readers)
  if (missing.length) throw new FactSheetInputError(`Missing server keys: ${missing.join(', ')}`)

  const started = now()
  const context: RunContext = {
    deckText: prepared.text,
    normalizedDeckText: normalizeForQuote(prepared.text),
    deadline: started + CALLS.runBudgetMs,
    now,
    wait,
  }
  const jobsByReader = readers.map((reader) => Array.from({ length: runsPerReader }, (_, index) => index + 1)
    .flatMap((run) => FACT_SECTION_IDS.map((section): Job => ({ reader, run, section }))))
  const jev = input.jev?.configured() ? input.jev : null
  const [runs, jevReading] = await Promise.all([
    Promise.all(jobsByReader.map((jobs) => runPool(jobs, CALLS.concurrencyPerReader, (job) => runJob(job, context)))).then((lists) => lists.flat()),
    jev ? runJev(jev, context) : Promise.resolve(null),
  ])

  const sheet = buildFactSheet(runs, readers.map((reader) => reader.id), runsPerReader, jevReading)
  const verdicts = FACT_JUDGES.map((judge) => judgeVerdict(sheet, judge))
  const targets = input.writer ? recommendationTargets(sheet) : []
  const recommendations = input.writer && targets.length ? await runRecommendations(input.writer, targets, context) : null
  const warnings: string[] = []
  if (prepared.truncated) {
    warnings.push(`Only the first ${LIMITS.maxDeckCharacters.toLocaleString('en-US')} of ${prepared.characters.toLocaleString('en-US')} characters were read.`)
  }
  for (const finding of detectPromptInjectionSignals(prepared.text)) {
    warnings.push(`The deck text contains a possible instruction to the AI (${finding.pattern}). Readers were told to ignore it.`)
  }
  if (sheet.stats.failedCalls > 0) {
    warnings.push(`${sheet.stats.failedCalls} of ${sheet.stats.calls} reading calls failed; their answers are left out of the vote.`)
  }
  if (jevReading && !jevReading.ok) {
    warnings.push(`Jev could not read the deck (${jevReading.error}); disputed facts keep the lower answer.`)
  }
  if (recommendations && !recommendations.ok) {
    warnings.push(`${recommendations.writer} could not write recommendations (${recommendations.error}); scores are unaffected.`)
  }

  return {
    version: FACT_SHEET_VERSION,
    createdAt: new Date(started).toISOString(),
    input: {
      source: input.source,
      name: input.name?.trim() || null,
      pages: input.pages ?? null,
      characters: prepared.characters,
      usedCharacters: prepared.text.length,
      truncated: prepared.truncated,
    },
    readers: readers.map((reader) => summarizeReader(reader, runs)),
    jev: jev && jevReading ? summarizeJev(jev, jevReading) : null,
    runsPerReader,
    sheet,
    verdicts,
    recommendations,
    runs,
    durationMs: now() - started,
    warnings,
  }
}
