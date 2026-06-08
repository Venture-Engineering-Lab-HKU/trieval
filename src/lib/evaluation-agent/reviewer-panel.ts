import {
  calculatePassingScoreThreshold,
  calculateWeightedScore,
  generateEvaluationSchema,
  parseDynamicEvaluation,
} from '@/lib/prompt-generator'
import type { EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { EvaluationMetric, Judge } from '@/lib/types'
import { evaluateReviewerPrompt, resolveReviewerModel, resolveReviewerProvider } from './reviewer-model'
import { buildReviewerPrompt } from './reviewer-prompt'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

type ParsedReviewerEvaluation = ReturnType<typeof parseDynamicEvaluation>

function scoreValues(scores: Record<string, number>, metrics: EvaluationMetric[]): number[] {
  return metrics
    .map((metric) => scores[metric.id])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
}

function shouldRetryCompressedScores(
  parsed: ParsedReviewerEvaluation,
  metrics: EvaluationMetric[]
): boolean {
  const values = scoreValues(parsed.scores, metrics)
  if (values.length < 3) return false

  const minScore = Math.min(...values)
  const maxScore = Math.max(...values)
  const averageScore = values.reduce((sum, value) => sum + value, 0) / values.length
  const roundedUniqueValues = new Set(values.map((value) => Math.round(value)))

  return maxScore - minScore <= 1.5 && roundedUniqueValues.size <= 2 && averageScore >= 3.5 && averageScore <= 7.5
}

function buildCompressionRetryPrompt(input: {
  prompt: string
  judge: Judge
  metrics: EvaluationMetric[]
}): string {
  const scoreMax = Math.max(...input.metrics.map((metric) => metric.max_score ?? 10), 10)
  const meaningfulGap = scoreMax >= 10 ? 'at least 2 points' : 'more than one point'
  const criteria = input.metrics
    .map((metric) => `- ${metric.id}: ${metric.name} (${metric.description})`)
    .join('\n')

  return `${input.prompt}

Reviewer quality retry for ${input.judge.name}:
- Your prior score profile was too compressed across criteria.
- Re-read the evidence through your own judge calibration and re-score from scratch.
- Identify the strongest-supported and weakest-supported criteria before assigning numbers.
- If the evidence quality differs materially across criteria, separate those scores clearly. On this rubric, a meaningful difference is usually ${meaningfulGap}.
- Keep scores close only if the submission is genuinely uniform across all criteria.
- Do not add random disagreement. Use evidence-backed disagreement from your judge lens.

Criteria to re-check:
${criteria}`
}

async function runReviewerAttempt(input: {
  prompt: string
  schema: unknown
  settings: EffectiveEvaluationSettings
}): Promise<{ raw: unknown; parsed: ParsedReviewerEvaluation }> {
  const raw = await evaluateReviewerPrompt({
    prompt: input.prompt,
    provider: input.settings.default_llm_provider,
    schema: input.schema,
  })
  const parsed = parseDynamicEvaluation(
    raw as string,
    input.settings.evaluation_metrics,
    input.settings.rejection_reasons
  )

  return { raw, parsed }
}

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
      let promptUsed = prompt
      let { raw, parsed } = await runReviewerAttempt({
        prompt,
        schema,
        settings: input.settings,
      })

      if (shouldRetryCompressedScores(parsed, input.settings.evaluation_metrics)) {
        const retryPrompt = buildCompressionRetryPrompt({
          prompt,
          judge,
          metrics: input.settings.evaluation_metrics,
        })
        try {
          const retryResult = await runReviewerAttempt({
            prompt: retryPrompt,
            schema,
            settings: input.settings,
          })
          raw = retryResult.raw
          parsed = retryResult.parsed
          promptUsed = retryPrompt
        } catch (error) {
          console.warn(`[evaluation-agent] Compressed-score retry failed for judge ${judge.judge_id}.`, error)
        }
      }

      const rawObject = raw && typeof raw === 'object' ? raw as { criterion_reasoning?: unknown } : {}
      const overallScore = Number(calculateWeightedScore(parsed.scores, input.settings.evaluation_metrics).toFixed(2))
      const passFail = overallScore >= calculatePassingScoreThreshold(input.settings.evaluation_metrics)
      const provider = resolveReviewerProvider(input.settings.default_llm_provider)
      const model = resolveReviewerModel(provider)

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
        prompt_used: promptUsed,
        raw_response: {
          provider,
          model,
          response: raw,
        },
      }
    })
  )
}
