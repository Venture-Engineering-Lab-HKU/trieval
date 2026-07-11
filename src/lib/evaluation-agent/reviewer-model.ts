import { evaluateWithGroq, getGroqModel } from '@/lib/llm/groq'
import type { LLMProvider } from '@/lib/types'

const GPT_OSS_REVIEWER_PROVIDERS = new Set<LLMProvider>([
  'openai-gpt-oss-120b',
  'openai-gpt-oss-20b',
])

export function resolveReviewerProvider(configuredProvider: LLMProvider): LLMProvider {
  const override = process.env.EVALUATION_AGENT_REVIEWER_PROVIDER?.trim()
  if (override && GPT_OSS_REVIEWER_PROVIDERS.has(override as LLMProvider)) {
    return override as LLMProvider
  }

  if (GPT_OSS_REVIEWER_PROVIDERS.has(configuredProvider)) {
    return configuredProvider
  }

  return 'openai-gpt-oss-120b'
}

export function resolveReviewerModel(provider: LLMProvider): string {
  return getGroqModel(resolveReviewerProvider(provider))
}

export async function evaluateReviewerPrompt(input: {
  prompt: string
  provider: LLMProvider
  schema: unknown
}): Promise<unknown> {
  const provider = resolveReviewerProvider(input.provider)
  return evaluateWithGroq(input.prompt, resolveReviewerModel(provider), input.schema)
}
