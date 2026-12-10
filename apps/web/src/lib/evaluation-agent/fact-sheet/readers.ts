import type Anthropic from '@anthropic-ai/sdk'
import type OpenAI from 'openai'

import { parseJsonObject, withSchemaInstruction } from './prompt'
import type { FactReaderId, TokenUsage } from './types'

// The two reading models. Both are pinned so a lab run can be compared with
// the research bench (2026-12-10: Claude Haiku 5.5 and DeepSeek Flash, three
// runs each, low reasoning effort).
export const FACT_SHEET_CLAUDE_MODEL = 'claude-haiku-5-5'
export const FACT_SHEET_DEEPSEEK_MODEL = 'deepseek-flash'

const ANTHROPIC_BASE_URL = 'https://api.anthropic.com'
const DEEPSEEK_BASE_URL = 'https://api.deepseek.com'
const CLAUDE_MAX_TOKENS = 16000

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

const MAX_RETRY_AFTER_MS = 30_000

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

function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, ' ').trim().slice(0, 200) || 'Unknown error'
}

function retryAfterMs(error: unknown): number | null {
  const headers = (error as { headers?: { get?: (name: string) => string | null } })?.headers
  const value = typeof headers?.get === 'function' ? headers.get('retry-after') : null
  const seconds = value ? Number(value) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : null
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

function hasKey(name: string): boolean {
  return Boolean(process.env[name]?.trim())
}

let anthropicClient: Promise<Anthropic> | null = null

function getAnthropic(): Promise<Anthropic> {
  if (!anthropicClient) {
    anthropicClient = import('@anthropic-ai/sdk').then(({ default: AnthropicClient }) => new AnthropicClient({
      apiKey: process.env.ANTHROPIC_API_KEY,
      // Always the public API, whatever ANTHROPIC_BASE_URL a machine may carry.
      baseURL: ANTHROPIC_BASE_URL,
      // The lab owns its retry budget (see run.ts) so attempts are not multiplied.
      maxRetries: 0,
    }))
  }
  return anthropicClient
}

let deepSeekClient: Promise<OpenAI> | null = null

function getDeepSeek(): Promise<OpenAI> {
  if (!deepSeekClient) {
    deepSeekClient = import('openai').then(({ default: OpenAIClient }) => new OpenAIClient({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: DEEPSEEK_BASE_URL,
      maxRetries: 0,
    }))
  }
  return deepSeekClient
}

export const claudeReader: FactReader = {
  id: 'claude',
  name: 'Claude',
  model: FACT_SHEET_CLAUDE_MODEL,
  envKey: 'ANTHROPIC_API_KEY',
  configured: () => hasKey('ANTHROPIC_API_KEY'),
  async read({ prompt, schema, timeoutMs }) {
    const client = await getAnthropic()
    let response: Anthropic.Message
    try {
      response = await client.messages.create({
        model: FACT_SHEET_CLAUDE_MODEL,
        max_tokens: CLAUDE_MAX_TOKENS,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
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
  name: 'DeepSeek',
  model: FACT_SHEET_DEEPSEEK_MODEL,
  envKey: 'DEEPSEEK_API_KEY',
  configured: () => hasKey('DEEPSEEK_API_KEY'),
  async read({ prompt, schema, timeoutMs }) {
    const client = await getDeepSeek()
    let response: OpenAI.Chat.Completions.ChatCompletion
    try {
      // DeepSeek has JSON mode but no schema enforcement, so the schema goes in the prompt.
      response = await client.chat.completions.create({
        model: FACT_SHEET_DEEPSEEK_MODEL,
        messages: [{ role: 'user', content: withSchemaInstruction(prompt, schema) }],
        response_format: { type: 'json_object' },
        reasoning_effort: 'low',
      }, { timeout: timeoutMs })
    } catch (error) {
      throw toReaderError('DeepSeek', error)
    }
    const choice = response.choices[0]
    if (choice?.finish_reason === 'length') throw new FactReaderError('DeepSeek ran out of output tokens', true)
    return {
      value: parseJsonObject(choice?.message?.content ?? ''),
      usage: response.usage
        ? { inputTokens: response.usage.prompt_tokens, outputTokens: response.usage.completion_tokens }
        : null,
    }
  },
}

export const FACT_SHEET_READERS: FactReader[] = [claudeReader, deepSeekReader]
