import type { ExecutionEngine } from '@trieval/evaluation-contracts'
import {
  EXECUTION_ENGINE_OPTIONS,
  getExecutionEngineOption,
  isDirectExecutionEngine,
  type SupportedDirectExecutionEngine,
} from './execution-engines'

export { isDirectExecutionEngine } from './execution-engines'
export type { SupportedDirectExecutionEngine } from './execution-engines'

type ExecutionPricing = {
  inputUsdPerMillion: number
  outputUsdPerMillion: number
}

const API_KEYS: Record<SupportedDirectExecutionEngine, string> = {
  OpenAI: 'OPENAI_API_KEY',
  Claude: 'ANTHROPIC_API_KEY',
  DeepSeek: 'DEEPSEEK_API_KEY',
  Groq: 'GROQ_API_KEY',
  Gemini: 'GEMINI_API_KEY',
}

const PRICING: Record<SupportedDirectExecutionEngine, ExecutionPricing> = {
  OpenAI: { inputUsdPerMillion: 0.2, outputUsdPerMillion: 1.2 },
  Claude: { inputUsdPerMillion: 3, outputUsdPerMillion: 15 },
  DeepSeek: { inputUsdPerMillion: 0.14, outputUsdPerMillion: 0.28 },
  Groq: { inputUsdPerMillion: 0.15, outputUsdPerMillion: 0.6 },
  Gemini: { inputUsdPerMillion: 0.5, outputUsdPerMillion: 3 },
}

export function resolveExecutionEngineModel(engine: ExecutionEngine | string | null | undefined): string | null {
  return getExecutionEngineOption(engine).model
}

export function resolveExecutionProvider(engine: ExecutionEngine | string | null | undefined): string {
  if (engine === 'Antigravity') return 'gemini'
  return getExecutionEngineOption(engine).provider
}

export function isExecutionEngineConfigured(engine: ExecutionEngine | string): boolean {
  if (engine === 'Codex') return true
  if (!isDirectExecutionEngine(engine)) return false
  return Boolean(process.env[API_KEYS[engine]])
}

export function getExecutionEngineAvailability() {
  return EXECUTION_ENGINE_OPTIONS.map((option) => ({
    ...option,
    configured: isExecutionEngineConfigured(option.value),
  }))
}

export function estimateExecutionCost(input: {
  engine: ExecutionEngine | string | null | undefined
  inputTokens: number
  outputTokens: number
}): { amountUsd: number | null; label: string } {
  const engine = input.engine
  if (!isDirectExecutionEngine(engine)) {
    return {
      amountUsd: null,
      label: engine === 'Codex'
        ? 'Tracked by the hosted Codex worker.'
        : 'Provider pricing is not configured for this legacy engine.',
    }
  }

  const pricing = PRICING[engine]
  const amountUsd = (input.inputTokens * pricing.inputUsdPerMillion + input.outputTokens * pricing.outputUsdPerMillion) / 1_000_000
  return {
    amountUsd,
    label: `Estimated at $${pricing.inputUsdPerMillion.toFixed(2)}/M input and $${pricing.outputUsdPerMillion.toFixed(2)}/M output tokens.`,
  }
}

export function getExecutionApiKey(engine: SupportedDirectExecutionEngine): string {
  return process.env[API_KEYS[engine]] || ''
}
