import type Anthropic from '@anthropic-ai/sdk'

import { FACT_SHEET_LAB_CONFIG } from './config'
import { parseJsonObject, withSchemaInstruction } from './prompt'
import type { FactReaderId, TokenUsage } from './types'

// The two reading models. Their settings are in config.ts; only their API
// keys come from the environment.
const CLAUDE = FACT_SHEET_LAB_CONFIG.readers.claude
const DEEPSEEK = FACT_SHEET_LAB_CONFIG.readers.deepseek

export type FactReadRequest = {
  prompt: string
  schema: Record<string, unknown>
  timeoutMs: number
}

export type FactReadResponse = {
  value: Record<string, unknown>
  usage: TokenUsage | null
}

export type FactReader = {
  id: FactReaderId
  name: string
  model: string
  envKey: string
  configured: () => boolean
  read: (request: FactReadRequest) => Promise<FactReadResponse>
}

export class FactReaderError extends Error {
  readonly retryable: boolean
  /** Wait the provider asked for before retrying, when it sent one. */
  readonly retryAfterMs: number | null

  constructor(message: string, retryable: boolean, retryAfterMs: number | null = null) {
    super(message)
    this.name = 'FactReaderError'
    this.retryable = retryable
    this.retryAfterMs = retryAfterMs
  }
}

export function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, ' ').trim().slice(0, 200) || 'Unknown error'
}

/** The provider's retry-after header, from an SDK error or a fetch Response, capped by config.ts. */
export function retryAfterMs(error: unknown): number | null {
  const headers = (error as { headers?: { get?: (name: string) => string | null } })?.headers
  const value = typeof headers?.get === 'function' ? headers.get('retry-after') : null
  const seconds = value ? Number(value) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, FACT_SHEET_LAB_CONFIG.calls.maxRetryAfterMs) : null
}

/** Rate limits, timeouts and server errors are worth another attempt; bad requests and auth errors are not. */
export function toReaderError(provider: string, error: unknown): FactReaderError {
  if (error instanceof FactReaderError) return error
  const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : null
  if (status !== null) {
    const retryable = status === 408 || status === 409 || status === 429 || status >= 500
    return new FactReaderError(`${provider} request failed (HTTP ${status}): ${shortMessage(error)}`, retryable, retryAfterMs(error))
  }
  return new FactReaderError(`${provider} request failed: ${shortMessage(error)}`, true)
}

/** The lab's only read of the environment: the provider API keys named in config.ts. */
export function apiKey(name: string): string | undefined {
  return process.env[name]?.trim() || undefined
}

let anthropicClient: Promise<Anthropic> | null = null

function getAnthropic(): Promise<Anthropic> {
  if (!anthropicClient) {
    anthropicClient = import('@anthropic-ai/sdk').then(({ default: AnthropicClient }) => new AnthropicClient({
      apiKey: apiKey(CLAUDE.apiKeyEnv),
      baseURL: CLAUDE.baseUrl,
      // The lab owns its retry budget (see run.ts) so attempts are not multiplied.
      maxRetries: 0,
    }))
  }
  return anthropicClient
}

export const claudeReader: FactReader = {
  id: 'claude',
  name: CLAUDE.name,
  model: CLAUDE.model,
  envKey: CLAUDE.apiKeyEnv,
  configured: () => Boolean(apiKey(CLAUDE.apiKeyEnv)),
  async read({ prompt, schema, timeoutMs }) {
    const client = await getAnthropic()
    let response: Anthropic.Message
    try {
      response = await client.messages.create({
        model: CLAUDE.model,
        max_tokens: CLAUDE.maxOutputTokens,
        output_config: { effort: CLAUDE.effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: prompt }],
      }, { timeout: timeoutMs })
    } catch (error) {
      throw toReaderError('Claude', error)
    }
    if (response.stop_reason === 'refusal') throw new FactReaderError('Claude declined to read this deck', false)
    if (response.stop_reason === 'max_tokens') throw new FactReaderError('Claude ran out of output tokens', true)
    const text = response.content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('')
    return {
      value: parseJsonObject(text),
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    }
  },
}

export const deepSeekReader: FactReader = {
  id: 'deepseek',
  name: DEEPSEEK.name,
  model: DEEPSEEK.model,
  envKey: DEEPSEEK.apiKeyEnv,
  configured: () => Boolean(apiKey(DEEPSEEK.apiKeyEnv)),
  async read({ prompt, schema, timeoutMs }) {
    const key = apiKey(DEEPSEEK.apiKeyEnv)
    if (!key) throw new FactReaderError(`${DEEPSEEK.apiKeyEnv} is not set`, false)
    type Completion = {
      choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }>
      usage?: { prompt_tokens?: number; completion_tokens?: number }
    }
    let completion: Completion
    try {
      // DeepSeek has JSON mode but no schema enforcement, so the schema goes in the prompt.
      const response = await fetch(`${DEEPSEEK.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: DEEPSEEK.model,
          messages: [{ role: 'user', content: withSchemaInstruction(prompt, schema) }],
          response_format: { type: 'json_object' },
          reasoning_effort: DEEPSEEK.reasoningEffort,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw Object.assign(new Error(detail || response.statusText), { status: response.status, headers: response.headers })
      }
      completion = await response.json() as Completion
    } catch (error) {
      throw toReaderError('DeepSeek', error)
    }
    const choice = completion.choices?.[0]
    if (choice?.finish_reason === 'length') throw new FactReaderError('DeepSeek ran out of output tokens', true)
    return {
      value: parseJsonObject(choice?.message?.content ?? ''),
      usage: completion.usage
        ? { inputTokens: Number(completion.usage.prompt_tokens) || 0, outputTokens: Number(completion.usage.completion_tokens) || 0 }
        : null,
    }
  },
}

export const FACT_SHEET_READERS: FactReader[] = [claudeReader, deepSeekReader]
