import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { Judge, LLMProvider } from '@/lib/types'
import { generatePromptFromTemplate } from '@/lib/evaluation/prompt-generator'
import { buildJudgeCalibrationAddendum } from './reviewer-calibration'
import type { SanitizedEvidencePackage } from './types'

function getReviewerEvidenceLimit(provider: LLMProvider): number {
  switch (provider) {
    case 'openai-gpt4':
    case 'openai-gpt3.5':
      return 12000
    case 'openai-gpt4o':
    case 'openai-gpt4o-mini':
      return 32000
    default:
      return 24000
  }
}

function trimReviewerEvidence(text: string, provider: LLMProvider): string {
  const limit = getReviewerEvidenceLimit(provider)
  if (text.length <= limit) return text

  return `${text.slice(0, limit)}

[Evidence truncated to fit the selected reviewer model context window. Score only from the visible evidence above; treat omitted material as unavailable rather than assuming it supports the submission.]`
}

export function buildReviewerPrompt(input: {
  judge: Judge
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): string {
  const deckContent = trimReviewerEvidence(
    input.evidence.text,
    input.settings.default_llm_provider
  )

  const basePrompt = generatePromptFromTemplate(
    input.settings.evaluation_prompt_template,
    input.judge,
    deckContent,
    input.settings.evaluation_metrics,
    input.settings.guidance_prompt,
    input.settings.rejection_reasons
  )

  return `${basePrompt}

${buildJudgeCalibrationAddendum({
  judge: input.judge,
  metrics: input.settings.evaluation_metrics,
})}`
}
