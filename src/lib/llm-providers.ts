import type { LLMConfig, LLMProvider } from '@/lib/types'

export const DEFAULT_LLM_PROVIDER: LLMProvider = 'openai-gpt4'

export const LLM_CONFIGS: Record<LLMProvider, LLMConfig> = {
  'openai-gpt4': {
    provider: 'openai-gpt4',
    model: 'GPT-4',
    description: '',
  },
  'openai-gpt3.5': {
    provider: 'openai-gpt3.5',
    model: 'GPT-3.5 Turbo',
    description: '',
  },
  'deepseek': {
    provider: 'deepseek',
    model: 'DeepSeek',
    description: '',
  },
  'grok-beta': {
    provider: 'grok-beta',
    model: 'Grok Beta',
    description: '',
  },
  'openai-gpt-oss-120b': {
    provider: 'openai-gpt-oss-120b',
    model: 'GPT-OSS 120B',
    description: '',
  },
  'openai-gpt-oss-20b': {
    provider: 'openai-gpt-oss-20b',
    model: 'GPT-OSS 20B',
    description: '',
  },
  'qwen-qwen3-32b': {
    provider: 'qwen-qwen3-32b',
    model: 'Qwen3 32B',
    description: '',
  },
  'moonshot-kimi-k2-instruct': {
    provider: 'moonshot-kimi-k2-instruct',
    model: 'Kimi K2 Instruct',
    description: '',
  },
  'meta-llama-guard-4-12b': {
    provider: 'meta-llama-guard-4-12b',
    model: 'Llama Guard 4 12B',
    description: '',
  },
  'openai-gpt4o': {
    provider: 'openai-gpt4o',
    model: 'GPT-4o',
    description: 'Supports multimodal inputs',
    supportsVision: true,
  },
  'openai-gpt4o-mini': {
    provider: 'openai-gpt4o-mini',
    model: 'GPT-4o Mini',
    description: 'Cost-efficient multimodal',
    supportsVision: true,
  },
}

export const LLM_PROVIDER_ORDER: LLMProvider[] = [
  'openai-gpt4',
  'openai-gpt4o',
  'openai-gpt4o-mini',
  'openai-gpt3.5',
  'deepseek',
  'grok-beta',
  'openai-gpt-oss-120b',
  'openai-gpt-oss-20b',
  'qwen-qwen3-32b',
  'moonshot-kimi-k2-instruct',
  'meta-llama-guard-4-12b',
]

export function isKnownLLMProvider(value: unknown): value is LLMProvider {
  return typeof value === 'string' && value in LLM_CONFIGS
}

