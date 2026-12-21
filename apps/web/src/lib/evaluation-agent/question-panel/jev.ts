import { createHash } from 'node:crypto'
import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { bankQuestion, DEFAULT_QUESTION_BANK, type QuestionBank } from './bank'
import { QUESTION_PANEL_GUIDE } from './questions'
import type { JevAnswer, PanelAnswers } from './scoring'

// Jev (TypeSafe's typed decision model) reads the deck once and answers every
// question independently, with a probability per answer level. One request per
// deck carries the text, the slide images and all the questions, the same
// request as the 2026-12-14 test (run_img.py, arm "text + images"). Only the
// API key comes from the environment.

const READER = PITCH_DECK_SCORING_CONFIG.jevQuestions.reader

export type SlideImage = {
  slide: number
  format: 'jpg' | 'png' | 'webp'
  data: Uint8Array
}

/** What Jev reads: the deck's text and/or its slides as images. */
export type DeckMaterial = {
  text: string
  slides: SlideImage[]
  /** Pages in the source PDF, when known. */
  pageCount: number | null
  /** Plain-language notes about what was left out, kept with the evidence. */
  notes: string[]
  /** The submitter's own context notes, sent beside the deck (not part of it). */
  submitterNotes?: string
}

export type TokenUsage = { inputTokens: number; outputTokens: number }

export type JevReading = {
  answers: PanelAnswers
  /** The version that answered, as Jev reports it. */
  model: string
  usage: TokenUsage | null
  /** Questions sent but not answered. */
  refused: string[]
  attempts: number
}

export class QuestionPanelError extends Error {
  readonly retryable: boolean
  readonly retryAfterMs: number | null

  constructor(message: string, retryable = false, retryAfterMs: number | null = null) {
    super(message)
    this.name = 'QuestionPanelError'
    this.retryable = retryable
    this.retryAfterMs = retryAfterMs
  }
}

export function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, ' ').trim().slice(0, 300) || 'Unknown error'
}

/** The only reads of the environment: API keys named in scoring-config.ts. */
export function apiKey(name: string): string | undefined {
  return process.env[name]?.trim() || undefined
}

/** A template's questions are about its subject ("Answer from what the climate infographic actually shows"). */
export function questionGuide(bank: QuestionBank): string {
  return bank === DEFAULT_QUESTION_BANK || bank.subject === DEFAULT_QUESTION_BANK.subject
    ? QUESTION_PANEL_GUIDE
    : QUESTION_PANEL_GUIDE.replace('pitch deck', bank.subject)
}

export function jevQuestions(questionIds: readonly string[], bank: QuestionBank = DEFAULT_QUESTION_BANK) {
  const guide = questionGuide(bank)
  return Object.fromEntries(questionIds.map((id) => {
    const question = bankQuestion(bank, id)
    return [id, { type: 'score', instructions: `${question.question} ${guide}`, criteria: [...question.levels] }]
  }))
}

function imageRef(image: SlideImage): string {
  return `img-${createHash('sha1').update(image.data).digest('hex').slice(0, 20)}`
}

/** The request body and the headers that turn on long decks and images (no key). */
export function jevRequest(material: DeckMaterial, questionIds: readonly string[], bank: QuestionBank = DEFAULT_QUESTION_BANK) {
  const state: Record<string, unknown> = {}
  const assets: Record<string, { type: 'image'; format: SlideImage['format']; data_base64: string }> = {}
  if (material.text.trim()) state.pitch_deck_text = material.text
  if (material.slides.length) {
    state.slides = material.slides.map((image) => {
      const ref = imageRef(image)
      assets[ref] = { type: 'image', format: image.format, data_base64: Buffer.from(image.data).toString('base64') }
      return { slide: image.slide, image: ref }
    })
  }
  if (!Object.keys(state).length) throw new QuestionPanelError('The deck has no readable text or slides')
  if (material.submitterNotes?.trim()) state.submitter_notes_not_in_deck = material.submitterNotes
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'TypeSafe-Danger-Zone-Long-Context': 'true',
  }
  if (material.slides.length) headers['TypeSafe-Danger-Zone-Images'] = 'true'
  const body: Record<string, unknown> = { model: READER.model, state, questions: jevQuestions(questionIds, bank) }
  if (material.slides.length) body.assets = assets
  return { body, headers }
}

function rounded(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/** Per question: probabilities normalised, the most likely level (a tie goes to the lower one) and the value 0 to 1. */
export function parseJevAnswers(payload: unknown, questionIds: readonly string[], bank: QuestionBank = DEFAULT_QUESTION_BANK): { answers: PanelAnswers; refused: string[] } {
  const raw = (payload as { answers?: unknown } | null)?.answers
  const all = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const answers: PanelAnswers = {}
  const refused: string[] = []
  for (const id of questionIds) {
    const levels = bankQuestion(bank, id).levels.length
    const answer = all[id] as { type?: unknown; probabilities?: unknown; confidence?: unknown } | undefined
    const given = answer?.type === 'score' && answer.probabilities && typeof answer.probabilities === 'object'
      ? answer.probabilities as Record<string, unknown>
      : null
    const weights = Array.from({ length: levels }, (_, index) => {
      const probability = Number(given?.[String(index)])
      return Number.isFinite(probability) && probability > 0 ? probability : 0
    })
    const total = weights.reduce((sum, probability) => sum + probability, 0)
    if (!given || total <= 0) {
      refused.push(id)
      continue
    }
    const probabilities = weights.map((probability) => probability / total)
    const option = probabilities.reduce((best, probability, index) => (probability > probabilities[best] ? index : best), 0)
    const expected = probabilities.reduce((sum, probability, index) => sum + probability * index, 0)
    const confidence = Number(answer?.confidence)
    answers[id] = {
      option,
      expected: rounded(expected),
      value: rounded(expected / (levels - 1)),
      confidence: answer?.confidence === null || answer?.confidence === undefined || !Number.isFinite(confidence)
        ? null
        : rounded(Math.min(1, Math.max(0, confidence))),
      probabilities: probabilities.map(rounded),
    }
  }
  return { answers, refused }
}

function usageOf(payload: unknown): TokenUsage | null {
  const usage = (payload as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage
  if (!usage || typeof usage !== 'object') return null
  return { inputTokens: Number(usage.input_tokens) || 0, outputTokens: Number(usage.output_tokens) || 0 }
}

function retryAfter(response: Response): number | null {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, READER.maxRetryAfterMs) : null
}

export type JevReader = {
  name: string
  model: string
  envKey: string
  configured: () => boolean
  read: (material: DeckMaterial, questionIds: readonly string[], bank?: QuestionBank) => Promise<JevReading>
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** `send` is fetch; tests pass a double. Retries rate limits, overload, timeouts and server errors. */
export function createJevReader(send: typeof fetch = (input, init) => fetch(input, init), sleep = wait): JevReader {
  async function once(material: DeckMaterial, questionIds: readonly string[], bank: QuestionBank) {
    const key = apiKey(READER.apiKeyEnv)
    if (!key) throw new QuestionPanelError(`${READER.apiKeyEnv} is not set, so Jev cannot score this deck`)
    const { body, headers } = jevRequest(material, questionIds, bank)
    let response: Response
    try {
      response = await send(READER.url, {
        method: 'POST',
        headers: { ...headers, Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(READER.requestTimeoutMs),
      })
    } catch (error) {
      throw new QuestionPanelError(`Jev request failed: ${shortMessage(error)}`, true)
    }
    if (!response.ok) {
      const status = response.status
      const detail = shortMessage(await response.text().catch(() => ''))
      const retryable = status === 408 || status === 409 || status === 429 || status >= 500
      throw new QuestionPanelError(`Jev request failed (HTTP ${status}): ${detail}`, retryable, retryAfter(response))
    }
    const payload: unknown = await response.json().catch(() => null)
    const { answers, refused } = parseJevAnswers(payload, questionIds, bank)
    if (!Object.keys(answers).length) throw new QuestionPanelError('Jev answered none of the questions', true)
    const served = (payload as { model?: unknown } | null)?.model
    return { answers, refused, model: typeof served === 'string' && served ? served : READER.model, usage: usageOf(payload) }
  }

  return {
    name: READER.name,
    model: READER.model,
    envKey: READER.apiKeyEnv,
    configured: () => Boolean(apiKey(READER.apiKeyEnv)),
    async read(material, questionIds, bank = DEFAULT_QUESTION_BANK) {
      let lastError: unknown = null
      for (let attempt = 1; attempt <= READER.maxAttempts; attempt += 1) {
        try {
          return { ...(await once(material, questionIds, bank)), attempts: attempt }
        } catch (error) {
          lastError = error
          if (!(error instanceof QuestionPanelError) || !error.retryable || attempt === READER.maxAttempts) break
          await sleep(error.retryAfterMs ?? READER.retryDelayMs * attempt)
        }
      }
      throw lastError instanceof Error ? lastError : new QuestionPanelError(shortMessage(lastError))
    },
  }
}

export const jevReader = createJevReader()

export type { JevAnswer }
