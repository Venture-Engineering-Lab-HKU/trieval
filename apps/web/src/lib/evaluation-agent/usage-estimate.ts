import { estimateExecutionCost } from './execution-provider'

export type EvaluationUsageEstimate = {
  estimate_version: 'v1'
  provider: string
  model: string | null
  judge_count: number
  repetitions: number
  page_count: number
  representation: string
  input_text_tokens: number
  image_tokens: number
  output_tokens: number
  total_tokens: number
  estimated_cost_usd: number | null
  cost_label: string
  assumptions: string[]
}

const CHARS_PER_TOKEN = 4
const IMAGE_TOKENS_PER_PAGE = 1_500
const OUTPUT_TOKENS_BY_FIELD: Record<string, number> = {
  score: 180,
  reasoning: 300,
  evidence: 220,
  recommendations: 200,
  risks: 120,
}

function ceilTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / CHARS_PER_TOKEN))
}

export function estimateEvaluationUsage(input: {
  prompts: string[]
  pageCount: number
  hasImages: boolean
  representation: string
  repetitions: number
  provider?: string
  model?: string | null
  requestedOutputFields?: string[]
}): EvaluationUsageEstimate {
  const judgeCount = Math.max(0, input.prompts.length)
  const repetitions = Math.max(1, input.repetitions)
  const requestedFields = Array.from(new Set(['score', ...(input.requestedOutputFields || [])]))
  const outputTokensPerJudge = requestedFields.reduce(
    (sum, field) => sum + (OUTPUT_TOKENS_BY_FIELD[field] || 0),
    0,
  )
  const inputTextTokens = input.prompts.reduce((sum, prompt) => sum + ceilTokens(prompt), 0) * repetitions
  const imageTokens = input.hasImages ? input.pageCount * IMAGE_TOKENS_PER_PAGE * judgeCount * repetitions : 0
  const outputTokens = judgeCount * repetitions * outputTokensPerJudge
  const totalTokens = inputTextTokens + imageTokens + outputTokens
  const cost = estimateExecutionCost({
    engine: input.provider,
    inputTokens: inputTextTokens + imageTokens,
    outputTokens,
  })

  return {
    estimate_version: 'v1',
    provider: input.provider || 'codex',
    model: input.model || null,
    judge_count: judgeCount,
    repetitions,
    page_count: input.pageCount,
    representation: input.representation,
    input_text_tokens: inputTextTokens,
    image_tokens: imageTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    estimated_cost_usd: cost.amountUsd,
    cost_label: cost.label,
    assumptions: [
      `Text uses an approximate ${CHARS_PER_TOKEN} characters per token conversion.`,
      `Images use an approximate ${IMAGE_TOKENS_PER_PAGE.toLocaleString()} tokens per page.`,
      `Output is budgeted at approximately ${outputTokensPerJudge.toLocaleString()} tokens per judge and repetition for: ${requestedFields.join(', ')}.`,
      'Actual provider usage recorded after the run is authoritative.',
    ],
  }
}
