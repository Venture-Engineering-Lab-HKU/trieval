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
const OUTPUT_TOKENS_PER_JUDGE = 900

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
}): EvaluationUsageEstimate {
  const judgeCount = Math.max(1, input.prompts.length)
  const repetitions = Math.max(1, input.repetitions)
  const inputTextTokens = input.prompts.reduce((sum, prompt) => sum + ceilTokens(prompt), 0) * repetitions
  const imageTokens = input.hasImages ? input.pageCount * IMAGE_TOKENS_PER_PAGE * judgeCount * repetitions : 0
  const outputTokens = judgeCount * repetitions * OUTPUT_TOKENS_PER_JUDGE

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
    total_tokens: inputTextTokens + imageTokens + outputTokens,
    estimated_cost_usd: null,
    cost_label: 'Tracked by the hosted Codex worker; no API dollar price is applied.',
    assumptions: [
      `Text uses an approximate ${CHARS_PER_TOKEN} characters per token conversion.`,
      `Images use an approximate ${IMAGE_TOKENS_PER_PAGE.toLocaleString()} tokens per page.`,
      `Output is budgeted at ${OUTPUT_TOKENS_PER_JUDGE.toLocaleString()} tokens per judge and repetition.`,
      'Actual provider usage recorded after the run is authoritative.',
    ],
  }
}
