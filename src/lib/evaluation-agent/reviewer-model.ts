import { evaluateWithDeepSeek } from '@/lib/llm/deepseek'
import { evaluateWithGroq, getGroqModel } from '@/lib/llm/groq'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { evaluateWithOpenAI } from '@/lib/llm/openai'
import type { LLMProvider } from '@/lib/types'

export function resolveReviewerProvider(configuredProvider: LLMProvider): LLMProvider {
  const override = process.env.EVALUATION_AGENT_REVIEWER_PROVIDER?.trim()
  if (override && isKnownLLMProvider(override)) {
    return override
  }

  // The database default is historically openai-gpt4, but the agent reviewer
  // path is high-volume. Use the Groq-hosted GPT-OSS reviewer unless a
  // team/admin explicitly selected a non-legacy provider or the env override is set.
  if (configuredProvider === 'openai-gpt4' || configuredProvider === 'openai-gpt3.5') {
    return 'openai-gpt-oss-120b'
  }

  return configuredProvider
}

export function resolveReviewerModel(provider: LLMProvider): string {
  const reviewerProvider = resolveReviewerProvider(provider)
  switch (reviewerProvider) {
    case 'openai-gpt4':
      return 'gpt-4'
    case 'openai-gpt3.5':
      return 'gpt-3.5-turbo'
    case 'openai-gpt4o':
      return 'gpt-4o'
    case 'openai-gpt4o-mini':
      return 'gpt-4o-mini'
    case 'deepseek':
      return 'deepseek-chat'
    default:
      return getGroqModel(provider)
  }
}

export async function evaluateReviewerPrompt(input: {
  prompt: string
  provider: LLMProvider
  schema: unknown
}): Promise<unknown> {
  const provider = resolveReviewerProvider(input.provider)

  switch (provider) {
    case 'openai-gpt4':
    case 'openai-gpt3.5':
    case 'openai-gpt4o':
    case 'openai-gpt4o-mini':
      return evaluateWithOpenAI(
        input.prompt,
        resolveReviewerModel(provider),
        input.schema,
        { schemaName: 'reviewer_pitch_evaluation' }
      )
    case 'deepseek':
      return evaluateWithDeepSeek(input.prompt, input.schema)
    default:
      return evaluateWithGroq(input.prompt, resolveReviewerModel(provider), input.schema)
  }
}
