import type { ExecutionEngine } from '@trieval/evaluation-contracts'

export type SupportedDirectExecutionEngine = 'OpenAI' | 'DeepSeek' | 'Groq' | 'Gemini' | 'Claude'

export type ExecutionEngineOption = {
  value: ExecutionEngine
  label: string
  description: string
  model: string | null
  provider: string
  requiresApiKey: boolean
}

export const EXECUTION_ENGINE_OPTIONS: ExecutionEngineOption[] = [
  {
    value: 'Codex',
    label: 'Codex',
    description: 'OpenAI · hosted worker',
    model: null,
    provider: 'codex',
    requiresApiKey: false,
  },
  {
    value: 'OpenAI',
    label: 'OpenAI · ChatGPT Luna',
    description: 'OpenAI API · GPT-5.6 Luna',
    model: 'gpt-5.6-luna',
    provider: 'openai',
    requiresApiKey: true,
  },
  {
    value: 'Claude',
    label: 'Claude · Sonnet',
    description: 'Anthropic API · Claude Sonnet 4',
    model: 'claude-sonnet-4-20250514',
    provider: 'anthropic',
    requiresApiKey: true,
  },
  {
    value: 'DeepSeek',
    label: 'DeepSeek · V4 Flash',
    description: 'DeepSeek API · DeepSeek V4 Flash',
    model: 'deepseek-v4-flash',
    provider: 'deepseek',
    requiresApiKey: true,
  },
  {
    value: 'Groq',
    label: 'Groq · GPT-OSS 120B',
    description: 'Groq API · OpenAI GPT-OSS 120B',
    model: 'openai/gpt-oss-120b',
    provider: 'groq',
    requiresApiKey: true,
  },
  {
    value: 'Gemini',
    label: 'Gemini · 3.7 Flash',
    description: 'Google AI API · Gemini 3.7 Flash',
    model: 'gemini-3.7-flash',
    provider: 'gemini',
    requiresApiKey: true,
  },
]

export function getExecutionEngineOption(engine: ExecutionEngine | string | null | undefined) {
  return EXECUTION_ENGINE_OPTIONS.find((option) => option.value === engine) || EXECUTION_ENGINE_OPTIONS[0]
}

export function isDirectExecutionEngine(value: ExecutionEngine | string | null | undefined): value is SupportedDirectExecutionEngine {
  return value === 'OpenAI' || value === 'DeepSeek' || value === 'Groq' || value === 'Gemini' || value === 'Claude'
}
