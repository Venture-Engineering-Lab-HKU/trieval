import { evaluateWithDeepSeek } from '@/lib/deepseek'
import {
  calculatePassingScoreThreshold,
  calculateWeightedScore,
  generateEvaluationSchema,
  parseDynamicEvaluation,
} from '@/lib/prompt-generator'
import type { EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { Judge } from '@/lib/types'
import { REVIEWER_MODEL } from './constants'
import { buildReviewerPrompt } from './reviewer-prompt'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

export async function runReviewerPanel(input: {
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): Promise<ReviewerEvaluationResult[]> {
  const schema = generateEvaluationSchema(input.settings.evaluation_metrics, input.settings.rejection_reasons)

  return Promise.all(
    input.judges.map(async (judge) => {
      const prompt = buildReviewerPrompt({
        judge,
        evidence: input.evidence,
        settings: input.settings,
      })
      const raw = await evaluateWithDeepSeek(prompt, schema)
      const parsed = parseDynamicEvaluation(
        raw as string,
        input.settings.evaluation_metrics,
        input.settings.rejection_reasons
      )
      const rawObject = raw && typeof raw === 'object' ? raw as { criterion_reasoning?: unknown } : {}
      const overallScore = Number(calculateWeightedScore(parsed.scores, input.settings.evaluation_metrics).toFixed(2))
      const passFail = overallScore >= calculatePassingScoreThreshold(input.settings.evaluation_metrics)

      return {
        judge,
        overall_score: overallScore,
        pass_fail: passFail,
        recommend_vote: passFail ? 'Y' : 'N',
        criterion_scores: parsed.scores,
        criterion_reasoning:
          rawObject.criterion_reasoning && typeof rawObject.criterion_reasoning === 'object'
            ? rawObject.criterion_reasoning as Record<string, string>
            : {},
        comments: parsed.comments,
        rejection_reasons: passFail ? [] : parsed.rejection_reasons,
        pros: parsed.pros,
        cons: parsed.cons,
        recommendations: parsed.recommendations,
        prompt_used: prompt,
        raw_response: {
          provider: REVIEWER_MODEL,
          response: raw,
        },
      }
    })
  )
}
