// DeepSeek: the one language model Trieval calls, for everything except reading
// a deck for scoring (Jev reads decks; see evaluation-agent/question-panel).
// Templates' questions, Scout, the dashboard assistant and growth research all
// go through here. Nothing here is secret: only the API key comes from the
// environment, and this file only names it.

export const DEEPSEEK_CONFIG = {
  name: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com',
  // The model the report writer was tested with (scoring-config.ts writer).
  model: 'deepseek-flash',
  apiKeyEnv: 'DEEPSEEK_API_KEY',
  requestTimeoutMs: 120_000,
  maxAttempts: 2,
  retryDelayMs: 2_000,
  maxOutputTokens: 4_000,
} as const

export class DeepSeekError extends Error {
  readonly retryable: boolean
  readonly status: number | null

  constructor(message: string, retryable = false, status: number | null = null) {
    super(message)
    this.name = 'DeepSeekError'
    this.retryable = retryable
    this.status = status
  }
}

export type DeepSeekMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: DeepSeekToolCall[] }
  | { role: 'tool'; content: string; tool_call_id: string }

export type DeepSeekToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }

export type DeepSeekTool = {
  type: 'function'
  function: { name: string; description?: string; parameters: Record<string, unknown> }
}

export type DeepSeekUsage = { inputTokens: number; outputTokens: number }

export type DeepSeekReply = {
  content: string | null
  toolCalls: DeepSeekToolCall[]
  model: string
  usage: DeepSeekUsage | null
  finishReason: string | null
}

export type DeepSeekRequest = {
  messages: DeepSeekMessage[]
  /** Ask for one JSON object (the prompt must say "JSON"). */
  json?: boolean
  maxTokens?: number
  temperature?: number
  tools?: DeepSeekTool[]
  toolChoice?: 'auto' | 'none' | 'required'
  timeoutMs?: number
  maxAttempts?: number
  /** Tests pass a fetch double. */
  send?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, ' ').trim().slice(0, 300) || 'Unknown error'
}

export function deepSeekKey(): string | undefined {
  return process.env[DEEPSEEK_CONFIG.apiKeyEnv]?.trim() || undefined
}

export function deepSeekConfigured(): boolean {
  return Boolean(deepSeekKey())
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function once(request: DeepSeekRequest): Promise<DeepSeekReply> {
  const key = deepSeekKey()
  if (!key) throw new DeepSeekError(`${DEEPSEEK_CONFIG.apiKeyEnv} is not set`)
  const send = request.send ?? ((input, init) => fetch(input, init))
  const body: Record<string, unknown> = {
    model: DEEPSEEK_CONFIG.model,
    max_tokens: request.maxTokens ?? DEEPSEEK_CONFIG.maxOutputTokens,
    messages: request.messages,
    // deepseek-flash thinks by default and can spend every output token on it.
    thinking: { type: 'disabled' },
  }
  if (request.json) body.response_format = { type: 'json_object' }
  if (typeof request.temperature === 'number') body.temperature = request.temperature
  if (request.tools?.length) {
    body.tools = request.tools
    body.tool_choice = request.toolChoice ?? 'auto'
  }
  let response: Response
  try {
    response = await send(`${DEEPSEEK_CONFIG.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(request.timeoutMs ?? DEEPSEEK_CONFIG.requestTimeoutMs),
    })
  } catch (error) {
    throw new DeepSeekError(`DeepSeek request failed: ${shortMessage(error)}`, true)
  }
  if (!response.ok) {
    const status = response.status
    const retryable = status === 408 || status === 409 || status === 429 || status >= 500
    throw new DeepSeekError(`DeepSeek request failed (HTTP ${status}): ${shortMessage(await response.text().catch(() => ''))}`, retryable, status)
  }
  const payload = await response.json().catch(() => null) as {
    model?: string
    choices?: Array<{ message?: { content?: string | null; tool_calls?: DeepSeekToolCall[] }; finish_reason?: string }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  } | null
  const choice = payload?.choices?.[0]
  if (!choice) throw new DeepSeekError('DeepSeek returned no answer', true)
  if (choice.finish_reason === 'length' && request.json) throw new DeepSeekError('DeepSeek ran out of output tokens', true)
  return {
    content: choice.message?.content ?? null,
    toolCalls: Array.isArray(choice.message?.tool_calls) ? choice.message.tool_calls : [],
    model: payload?.model || DEEPSEEK_CONFIG.model,
    usage: payload?.usage
      ? { inputTokens: Number(payload.usage.prompt_tokens) || 0, outputTokens: Number(payload.usage.completion_tokens) || 0 }
      : null,
    finishReason: choice.finish_reason ?? null,
  }
}

/** One chat request, retried on rate limits, overload, timeouts and server errors. */
export async function deepSeekChat(request: DeepSeekRequest): Promise<DeepSeekReply> {
  const attempts = request.maxAttempts ?? DEEPSEEK_CONFIG.maxAttempts
  const sleep = request.sleep ?? wait
  let lastError: unknown = null
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await once(request)
    } catch (error) {
      lastError = error
      if (!(error instanceof DeepSeekError) || !error.retryable || attempt === attempts) break
      await sleep(DEEPSEEK_CONFIG.retryDelayMs * attempt)
    }
  }
  throw lastError instanceof Error ? lastError : new DeepSeekError(shortMessage(lastError))
}

export function parseJsonReply(text: string | null): unknown {
  try {
    return JSON.parse((text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    throw new DeepSeekError('DeepSeek did not return JSON', true)
  }
}

/** One JSON request: the reply parsed, with the model and token use. */
export async function deepSeekJson(
  prompt: string | DeepSeekMessage[],
  options: Omit<DeepSeekRequest, 'messages' | 'json'> = {},
): Promise<{ value: unknown; model: string; usage: DeepSeekUsage | null }> {
  const messages: DeepSeekMessage[] = typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt
  const attempts = options.maxAttempts ?? DEEPSEEK_CONFIG.maxAttempts
  let lastError: unknown = null
  // A reply that is not JSON is retried like a server error.
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const reply = await deepSeekChat({ ...options, messages, json: true, maxAttempts: 1 })
      return { value: parseJsonReply(reply.content), model: reply.model, usage: reply.usage }
    } catch (error) {
      lastError = error
      if (!(error instanceof DeepSeekError) || !error.retryable || attempt === attempts) break
      await (options.sleep ?? wait)(DEEPSEEK_CONFIG.retryDelayMs * attempt)
    }
  }
  throw lastError instanceof Error ? lastError : new DeepSeekError(shortMessage(lastError))
}

/** Plain text from one request. */
export async function deepSeekText(
  prompt: string | DeepSeekMessage[],
  options: Omit<DeepSeekRequest, 'messages' | 'json'> = {},
): Promise<string> {
  const messages: DeepSeekMessage[] = typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt
  const reply = await deepSeekChat({ ...options, messages })
  return (reply.content ?? '').trim()
}
