import type { LLMConfig, LLMProvider } from '@/lib/types'

// DeepSeek is the only language model Trieval calls (lib/llm/deepseek.ts).
// Settings saved before 21 Dec 2026 may still name an older provider; it is
// read as DeepSeek.
export const DEFAULT_LLM_PROVIDER: LLMProvider = 'deepseek'

export const LLM_CONFIGS: Record<LLMProvider, LLMConfig> = {
  deepseek: {
    provider: 'deepseek',
    model: 'DeepSeek',
    description: '',
  },
}

export const LLM_PROVIDER_ORDER: LLMProvider[] = ['deepseek']

export function isKnownLLMProvider(value: unknown): value is LLMProvider {
  return typeof value === 'string' && value in LLM_CONFIGS
}

/** A saved provider (any value), read as the one Trieval still has. */
export function effectiveLLMProvider(saved?: unknown): LLMProvider {
  return isKnownLLMProvider(saved) ? saved : DEFAULT_LLM_PROVIDER
}
