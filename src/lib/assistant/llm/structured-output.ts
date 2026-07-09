import { toJSONSchema, type ZodType } from 'zod'
import { withOpikSpan } from '@/lib/observability/opik'

type JsonMode = 'json_schema' | 'json_object' | 'prompt_only'

type CompleteJsonInput<T> = {
  system: string
  user: string
  schema: ZodType<T>
  schemaName: string
  fallback: T
  temperature?: number
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    // Try fenced or surrounding prose fallbacks below.
  }

  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fenced?.[1]) {
    return JSON.parse(fenced[1])
  }

  const objectMatch = content.match(/\{[\s\S]*\}/)
  if (objectMatch) {
    return JSON.parse(objectMatch[0])
  }

  throw new Error('Model did not return valid JSON')
}

function jsonInstruction(schemaName: string) {
  return [
    `Return only one valid JSON object for ${schemaName}.`,
    'Do not include markdown fences, comments, or extra prose.',
    'Use empty arrays instead of null for list fields.',
  ].join('\n')
}

function shouldUseOpenAI() {
  return Boolean(process.env.OPENAI_API_KEY)
}

function shouldUseGroq() {
  return Boolean(process.env.GROQ_API_KEY)
}

function shouldUseDeepSeek() {
  return Boolean(process.env.DEEPSEEK_API_KEY)
}

function openAIModel() {
  return process.env.WORKSPACE_ASSISTANT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini'
}

function groqModel() {
  return process.env.WORKSPACE_ASSISTANT_GROQ_MODEL || 'openai/gpt-oss-120b'
}

async function callOpenAI<T>(input: CompleteJsonInput<T>, mode: JsonMode): Promise<unknown> {
  const { default: OpenAI } = await import('openai')
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const model = openAIModel()
  const params: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: `${input.user}\n\n${jsonInstruction(input.schemaName)}` },
    ],
    temperature: input.temperature ?? 0.2,
    max_tokens: 3500,
  }

  if (mode === 'json_schema') {
    params.response_format = {
      type: 'json_schema',
      json_schema: {
        name: input.schemaName,
        strict: true,
        schema: toJSONSchema(input.schema),
      },
    }
  } else if (mode === 'json_object') {
    params.response_format = { type: 'json_object' }
  }

  const response = await openai.chat.completions.create(params as never)
  const content = response.choices[0]?.message?.content
  if (!content) throw new Error('OpenAI returned no content')
  return parseJson(content)
}

async function callGroq<T>(input: CompleteJsonInput<T>): Promise<unknown> {
  const { default: Groq } = await import('groq-sdk')
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const response = await groq.chat.completions.create({
    model: groqModel(),
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: `${input.user}\n\n${jsonInstruction(input.schemaName)}` },
    ],
    temperature: input.temperature ?? 0.2,
    max_tokens: 3500,
    response_format: { type: 'json_object' },
  })
  const content = response.choices[0]?.message?.content
  if (!content) throw new Error('Groq returned no content')
  return parseJson(content)
}

async function callDeepSeek<T>(input: CompleteJsonInput<T>): Promise<unknown> {
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.WORKSPACE_ASSISTANT_DEEPSEEK_MODEL || 'deepseek-chat',
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: `${input.user}\n\n${jsonInstruction(input.schemaName)}` },
      ],
      temperature: input.temperature ?? 0.2,
      max_tokens: 3500,
      response_format: { type: 'json_object' },
    }),
  })

  if (!response.ok) {
    throw new Error(`DeepSeek request failed with ${response.status}`)
  }

  const data = await response.json()
  const content = data?.choices?.[0]?.message?.content
  if (!content) throw new Error('DeepSeek returned no content')
  return parseJson(content)
}

export async function completeJson<T>(input: CompleteJsonInput<T>): Promise<T> {
  const attempts: Array<{
    provider: string
    model: string
    mode: JsonMode | 'json_object'
    run: () => Promise<unknown>
  }> = []

  if (shouldUseOpenAI()) {
    attempts.push({ provider: 'openai', model: openAIModel(), mode: 'json_schema', run: () => callOpenAI(input, 'json_schema') })
    attempts.push({ provider: 'openai', model: openAIModel(), mode: 'json_object', run: () => callOpenAI(input, 'json_object') })
    attempts.push({ provider: 'openai', model: openAIModel(), mode: 'prompt_only', run: () => callOpenAI(input, 'prompt_only') })
  }

  if (shouldUseGroq()) {
    attempts.push({ provider: 'groq', model: groqModel(), mode: 'json_object', run: () => callGroq(input) })
  }

  if (shouldUseDeepSeek()) {
    attempts.push({
      provider: 'deepseek',
      model: process.env.WORKSPACE_ASSISTANT_DEEPSEEK_MODEL || 'deepseek-chat',
      mode: 'json_object',
      run: () => callDeepSeek(input),
    })
  }

  for (const [index, attempt] of attempts.entries()) {
    try {
      const candidate = await withOpikSpan({
        name: 'assistant.llm.structured_output',
        type: 'llm',
        provider: attempt.provider,
        model: attempt.model,
        input: {
          schema_name: input.schemaName,
          system: input.system,
          user: input.user,
          temperature: input.temperature ?? 0.2,
        },
        metadata: {
          schema_name: input.schemaName,
          attempt_index: index + 1,
          response_mode: attempt.mode,
        },
        output: (value) => ({
          schema_name: input.schemaName,
          parsed: value,
        }),
      }, attempt.run)
      const parsed = input.schema.safeParse(candidate)
      if (parsed.success) return parsed.data
    } catch (error) {
      console.warn('[workspace-assistant] structured model attempt failed', error)
    }
  }

  return input.fallback
}
