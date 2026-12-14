import { FACT_SHEET_LAB_CONFIG } from './config'
import { FACT_QUESTIONS } from './questions'
import { apiKey, FactReaderError, retryAfterMs, shortMessage } from './readers'
import type { JevAnswer, TokenUsage } from './types'

// TypeSafe's Jev settles disputed facts. One call puts all 20 fact questions to
// it as typed "score" questions whose criteria are the options, worst first,
// and it returns a probability per option. It writes no text, so nothing it
// says can be quote-checked: consensus.ts lets it choose only between answers
// the readers gave. Its settings are in config.ts; only its key comes from the
// environment.

const JEV = FACT_SHEET_LAB_CONFIG.tieBreaker

/** The guidance the research bench gave Jev (judge-experiment 2026-12-10-real-jev). */
const GUIDE = 'Answer from what the pitch deck text actually shows. If unsure between two options, choose the lower one.'

export type JevRequest = { deckText: string; timeoutMs: number }

export type JevResponse = {
  answers: Record<string, JevAnswer>
  /** The version that answered, as Jev reports it. */
  model: string
  usage: TokenUsage | null
}

export type JevTieBreaker = {
  name: string
  model: string
  envKey: string
  configured: () => boolean
  read: (request: JevRequest) => Promise<JevResponse>
}

export function jevRequestBody(deckText: string) {
  return {
    model: JEV.model,
    state: { pitch_deck_text: deckText },
    questions: Object.fromEntries(FACT_QUESTIONS.map((question) => [question.id, {
      type: 'score',
      instructions: `${question.question} ${GUIDE}`,
      criteria: question.options,
    }])),
  }
}

function rounded(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** Per question: the most likely option (a tie goes to the lower one), the expected option and Jev's confidence. */
export function parseJevAnswers(payload: unknown): Record<string, JevAnswer> {
  const answers = (payload as { answers?: unknown } | null)?.answers
  if (!answers || typeof answers !== 'object') return {}
  const parsed: Record<string, JevAnswer> = {}
  for (const question of FACT_QUESTIONS) {
    const answer = (answers as Record<string, unknown>)[question.id] as { type?: unknown; probabilities?: unknown; confidence?: unknown } | undefined
    if (!answer || answer.type !== 'score' || !answer.probabilities || typeof answer.probabilities !== 'object') continue
    const raw = question.options.map((_, index) => {
      const probability = Number((answer.probabilities as Record<string, unknown>)[String(index)])
      return Number.isFinite(probability) && probability > 0 ? probability : 0
    })
    const total = raw.reduce((sum, probability) => sum + probability, 0)
    if (total <= 0) continue
    const probabilities = raw.map((probability) => probability / total)
    const option = probabilities.reduce((best, probability, index) => (probability > probabilities[best] ? index : best), 0)
    const confidence = Number(answer.confidence)
    parsed[question.id] = {
      option,
      expected: rounded(probabilities.reduce((sum, probability, index) => sum + probability * index, 0)),
      confidence: answer.confidence === null || answer.confidence === undefined || !Number.isFinite(confidence)
        ? null
        : rounded(Math.min(1, Math.max(0, confidence))),
      probabilities: probabilities.map(rounded),
    }
  }
  return parsed
}

function usageOf(payload: unknown): TokenUsage | null {
  const usage = (payload as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage
  if (!usage || typeof usage !== 'object') return null
  return { inputTokens: Number(usage.input_tokens) || 0, outputTokens: Number(usage.output_tokens) || 0 }
}

/** `send` is fetch; tests pass a double. */
export function createJevTieBreaker(send: typeof fetch = (input, init) => fetch(input, init)): JevTieBreaker {
  return {
    name: JEV.name,
    model: JEV.model,
    envKey: JEV.apiKeyEnv,
    configured: () => Boolean(apiKey(JEV.apiKeyEnv)),
    async read({ deckText, timeoutMs }) {
      let response: Response
      try {
        response = await send(JEV.url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey(JEV.apiKeyEnv) ?? ''}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(jevRequestBody(deckText)),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        throw new FactReaderError(`Jev request failed: ${shortMessage(error)}`, true)
      }
      if (!response.ok) {
        // 429 rate limit and 529 overload are worth another attempt; bad requests and auth errors are not.
        const status = response.status
        const detail = shortMessage(await response.text().catch(() => ''))
        const retryable = status === 408 || status === 409 || status === 429 || status >= 500
        throw new FactReaderError(`Jev request failed (HTTP ${status}): ${detail}`, retryable, retryAfterMs(response))
      }
      const payload: unknown = await response.json().catch(() => null)
      const answers = parseJevAnswers(payload)
      if (!Object.keys(answers).length) throw new FactReaderError('Jev answered none of the fact questions', true)
      const served = (payload as { model?: unknown }).model
      return { answers, model: typeof served === 'string' && served ? served : JEV.model, usage: usageOf(payload) }
    },
  }
}

export const jevTieBreaker = createJevTieBreaker()
