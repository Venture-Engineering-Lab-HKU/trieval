import type { EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { Judge } from '@/lib/types'
import { generatePromptFromTemplate } from '@/lib/prompt-generator'
import { UNTRUSTED_CONTENT_WARNING } from './constants'
import type { SanitizedEvidencePackage } from './types'

export function buildReviewerPrompt(input: {
  judge: Judge
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): string {
  const deckContent = `${UNTRUSTED_CONTENT_WARNING}

${input.evidence.text}`

  return generatePromptFromTemplate(
    input.settings.evaluation_prompt_template,
    input.judge,
    deckContent,
    input.settings.evaluation_metrics,
    input.settings.guidance_prompt,
    input.settings.rejection_reasons
  )
}
