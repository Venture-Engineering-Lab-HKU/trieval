import { EVALUATION_TEXT_LIMIT } from '../constants'
import { detectPromptInjectionSignals } from '../prompt-security'
import { buildFactSheet } from './consensus'
import { FACT_JUDGES } from './judges'
import {
  buildSectionPrompt,
  FACT_SECTION_IDS,
  parseSectionAnswers,
  sectionSchema,
  type ParsedAnswer,
} from './prompt'
import { FACT_SHEET_VERSION, type FactSectionId } from './questions'
import { normalizeForQuote, quoteFound } from './quote-check'
import { FACT_SHEET_READERS, type FactReader, type FactReaderError } from './readers'
import { judgeVerdict } from './scoring'
import type {
  FactJudgeLabResult,
  FactReaderSummary,
  FactRunAnswer,
  FactSectionRun,
} from './types'

// One lab run: every reader answers every section, several times, in
// parallel. A failed call is recorded and left out of the vote rather than
// failing the whole run, and the run stops starting retries well before the
// route's 300 second limit.

export const FACT_SHEET_RUN_OPTIONS = [1, 3] as const
export const DEFAULT_FACT_SHEET_RUNS = 3
export const FACT_SHEET_TEXT_LIMIT = EVALUATION_TEXT_LIMIT
export const MIN_FACT_SHEET_TEXT = 200

const READER_CONCURRENCY = 6
const MAX_ATTEMPTS = 3
const REQUEST_TIMEOUT_MS = 90_000
const RUN_BUDGET_MS = 240_000
const MIN_ATTEMPT_WINDOW_MS = 20_000
const RETRY_DELAY_MS = 2_000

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
  const truncated = cleaned.length > FACT_SHEET_TEXT_LIMIT
  return { text: truncated ? cleaned.slice(0, FACT_SHEET_TEXT_LIMIT) : cleaned, characters: cleaned.length, truncated }
}

export function normalizeRunCount(value: unknown): number {
  const count = Number(value)
  return (FACT_SHEET_RUN_OPTIONS as readonly number[]).includes(count) ? count : DEFAULT_FACT_SHEET_RUNS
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

async function runJob(job: Job, context: RunContext): Promise<FactSectionRun> {
  const started = context.now()
  const prompt = buildSectionPrompt(context.deckText, job.section)
  const schema = sectionSchema(job.section)
  let attempts = 0
  let lastError = 'The time budget for this run was used up before the call started'

  while (attempts < MAX_ATTEMPTS) {
    const remaining = context.deadline - context.now()
    if (remaining < MIN_ATTEMPT_WINDOW_MS) break
    attempts += 1
    try {
      const response = await job.reader.read({ prompt, schema, timeoutMs: Math.min(REQUEST_TIMEOUT_MS, remaining) })
      return {
        reader: job.reader.id,
        model: job.reader.model,
        run: job.run,
        section: job.section,
        ok: true,
        error: null,
        answers: checkQuotes(parseSectionAnswers(response.value, job.section), context.normalizedDeckText),
        usage: response.usage,
        attempts,
        durationMs: context.now() - started,
      }
    } catch (error) {
      const failure = readerFailure(error)
      lastError = failure.message
      if (!failure.retryable) break
      if (attempts < MAX_ATTEMPTS) await context.wait(failure.retryAfterMs ?? RETRY_DELAY_MS * attempts)
    }
  }

  return {
    reader: job.reader.id,
    model: job.reader.model,
    run: job.run,
    section: job.section,
    ok: false,
    error: lastError,
    answers: {},
    usage: null,
    attempts,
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
  now?: () => number
  wait?: (milliseconds: number) => Promise<void>
}

export async function runFactSheetJudges(input: FactSheetRunInput): Promise<FactJudgeLabResult> {
  const now = input.now ?? Date.now
  const wait = input.wait ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const readers = input.readers ?? FACT_SHEET_READERS
  const runsPerReader = normalizeRunCount(input.runsPerReader)
  const prepared = prepareDeckText(input.text)
  if (prepared.text.length < MIN_FACT_SHEET_TEXT) {
    throw new FactSheetInputError(
      `The deck needs at least ${MIN_FACT_SHEET_TEXT} characters of text; found ${prepared.text.length}. A scanned PDF has no text to read, so paste the text instead.`,
    )
  }
  const missing = missingReaderKeys(readers)
  if (missing.length) throw new FactSheetInputError(`Missing server keys: ${missing.join(', ')}`)

  const started = now()
  const context: RunContext = {
    deckText: prepared.text,
    normalizedDeckText: normalizeForQuote(prepared.text),
    deadline: started + RUN_BUDGET_MS,
    now,
    wait,
  }
  const jobsByReader = readers.map((reader) => Array.from({ length: runsPerReader }, (_, index) => index + 1)
    .flatMap((run) => FACT_SECTION_IDS.map((section): Job => ({ reader, run, section }))))
  const runs = (await Promise.all(jobsByReader.map((jobs) => runPool(jobs, READER_CONCURRENCY, (job) => runJob(job, context))))).flat()

  const sheet = buildFactSheet(runs, readers.map((reader) => reader.id), runsPerReader)
  const warnings: string[] = []
  if (prepared.truncated) {
    warnings.push(`Only the first ${FACT_SHEET_TEXT_LIMIT.toLocaleString('en-US')} of ${prepared.characters.toLocaleString('en-US')} characters were read.`)
  }
  for (const finding of detectPromptInjectionSignals(prepared.text)) {
    warnings.push(`The deck text contains a possible instruction to the AI (${finding.pattern}). Readers were told to ignore it.`)
  }
  if (sheet.stats.failedCalls > 0) {
    warnings.push(`${sheet.stats.failedCalls} of ${sheet.stats.calls} reading calls failed; their answers are left out of the vote.`)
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
    runsPerReader,
    sheet,
    verdicts: FACT_JUDGES.map((judge) => judgeVerdict(sheet, judge)),
    runs,
    durationMs: now() - started,
    warnings,
  }
}
