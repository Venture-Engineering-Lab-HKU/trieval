import {
  calculatePassingScoreThreshold,
  calculateWeightedScore,
  generateEvaluationSchema,
  parseDynamicEvaluation,
} from '@/lib/evaluation/prompt-generator'
import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric, Judge } from '@/lib/types'
import { evaluateReviewerPrompt, resolveReviewerModel, resolveReviewerProvider } from './reviewer-model'
import { buildReviewerPrompt } from './reviewer-prompt'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

type ParsedReviewerEvaluation = ReturnType<typeof parseDynamicEvaluation>
type ReviewerBuildInput = {
  judge: Judge
  raw: unknown
  parsed: ParsedReviewerEvaluation
  promptUsed: string
  settings: EffectiveEvaluationSettings
}

function scoreValues(scores: Record<string, number>, metrics: EvaluationMetric[]): number[] {
  return metrics
    .map((metric) => scores[metric.id])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
}

function textParts(judge: Judge): string {
  return [
    judge.title,
    judge.firm,
    judge.expertise,
    judge.investment_strategy,
    judge.personality,
    ...(judge.traits?.industry_focus || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function metricText(metric: EvaluationMetric): string {
  return `${metric.id} ${metric.name} ${metric.description}`.toLowerCase()
}

function containsAny(value: string, keywords: string[]): boolean {
  return keywords.some((keyword) => value.includes(keyword))
}

function metricRange(metric: EvaluationMetric): { min: number; max: number } {
  const inferredMax = metric.max_score ?? 7
  return {
    min: metric.min_score ?? (inferredMax >= 10 ? 0 : 1),
    max: metric.max_score ?? 7,
  }
}

function metricStep(metric: EvaluationMetric): number {
  const step = Number(metric.score_step)
  if (Number.isFinite(step) && step > 0) return step
  const { min, max } = metricRange(metric)
  return min === 0 && max === 10 ? 0.1 : 1
}

function normalizeScoreToMetric(score: number, metric: EvaluationMetric): number {
  const { min, max } = metricRange(metric)
  const step = metricStep(metric)
  const clamped = Math.max(min, Math.min(max, score))
  const decimals = step.toString().includes('.') ? step.toString().split('.')[1]?.length ?? 0 : 0
  const stepped = min + Math.round((clamped - min) / step) * step
  return Number(Math.max(min, Math.min(max, stepped)).toFixed(Math.min(Math.max(decimals, 0), 4)))
}

function scoreCalibrationAdjustment(judge: Judge, metric: EvaluationMetric): number {
  const judgeText = textParts(judge)
  const target = metricText(metric)
  const strictness = judge.traits?.strictness ?? 3
  const riskTolerance = judge.traits?.risk_tolerance ?? 3

  const isScienceJudge = containsAny(judgeText, ['science', 'scientific', 'climate', 'environmental', 'accuracy', 'factual'])
  const isVisualJudge = containsAny(judgeText, ['visual', 'design', 'infographic', 'communication', 'audience', 'readability', 'hierarchy'])
  const isInstructorJudge = containsAny(judgeText, ['instructor', 'teaching', 'undergraduate', 'assessment', 'grader', 'rubric'])
  const isScienceMetric = containsAny(target, ['science', 'scientific', 'climate', 'accuracy', 'factual', 'content'])
  const isVisualMetric = containsAny(target, ['visual', 'design', 'communication', 'originality', 'readability', 'hierarchy'])

  let adjustment = 0

  if (isScienceJudge && isScienceMetric) adjustment -= 0.25
  if (isVisualJudge && isVisualMetric) adjustment -= 0.35

  if (isInstructorJudge) adjustment += 0.05
  if (strictness >= 5 && ((isScienceJudge && isScienceMetric) || (isVisualJudge && isVisualMetric))) adjustment -= 0.2
  if (strictness <= 2 && ((isScienceJudge && isScienceMetric) || (isVisualJudge && isVisualMetric))) adjustment += 0.2
  if (riskTolerance <= 2 && isScienceMetric && isScienceJudge) adjustment -= 0.15
  if (riskTolerance >= 4 && isVisualMetric && isVisualJudge) adjustment += 0.1

  return adjustment
}

function applyJudgeScoreCalibration(
  scores: Record<string, number>,
  judge: Judge,
  metrics: EvaluationMetric[]
): Record<string, number> {
  return Object.fromEntries(
    metrics.map((metric) => {
      const score = scores[metric.id]
      if (typeof score !== 'number' || !Number.isFinite(score)) return [metric.id, score]
      return [metric.id, normalizeScoreToMetric(score + scoreCalibrationAdjustment(judge, metric), metric)]
    })
  )
}

function shouldRetryCompressedScores(
  parsed: ParsedReviewerEvaluation,
  metrics: EvaluationMetric[]
): boolean {
  const values = scoreValues(parsed.scores, metrics)
  if (values.length < 2) return false

  const minScore = Math.min(...values)
  const maxScore = Math.max(...values)
  const averageScore = values.reduce((sum, value) => sum + value, 0) / values.length
  const roundedUniqueValues = new Set(values.map((value) => Math.round(value)))
  const scoreMax = Math.max(...metrics.map((metric) => metric.max_score ?? 10), 10)
  const compressedGap = scoreMax >= 10 ? 1.5 : 1

  return maxScore - minScore <= compressedGap && roundedUniqueValues.size <= 2 && averageScore >= 3.5 && averageScore <= 8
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
- Your written strengths, concerns, and recommendations must be specific to ${input.judge.name}'s role, expertise, scoring preferences, personality, and focus areas.
- If the evidence quality differs materially across criteria, separate those scores clearly. On this rubric, a meaningful difference is usually ${meaningfulGap}.
- Keep scores close only if the submission is genuinely uniform across all criteria.
- Do not add random disagreement. Use evidence-backed disagreement from your judge lens.

Criteria to re-check:
${criteria}`
}

function normalizeText(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 3)
}

function textSimilarity(left: string, right: string): number {
  const leftTokens = new Set(normalizeText(left))
  const rightTokens = new Set(normalizeText(right))
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0

  let intersection = 0
  for (const token of leftTokens) {
    if (rightTokens.has(token)) intersection += 1
  }

  const union = new Set([...leftTokens, ...rightTokens]).size
  return union > 0 ? intersection / union : 0
}

function reviewerFeedbackText(report: ReviewerEvaluationResult): string {
  return [
    report.comments,
    ...report.pros,
    ...report.cons,
    ...report.recommendations,
  ].join(' ')
}

function scoreProfileDistance(
  left: ReviewerEvaluationResult,
  right: ReviewerEvaluationResult,
  metrics: EvaluationMetric[]
): number {
  const distances = metrics
    .map((metric) => {
      const leftScore = left.criterion_scores[metric.id]
      const rightScore = right.criterion_scores[metric.id]
      return typeof leftScore === 'number' && typeof rightScore === 'number'
        ? Math.abs(leftScore - rightScore)
        : null
    })
    .filter((value): value is number => value !== null)

  if (distances.length === 0) return Number.POSITIVE_INFINITY
  return distances.reduce((sum, value) => sum + value, 0) / distances.length
}

function reportsAreTooSimilar(
  left: ReviewerEvaluationResult,
  right: ReviewerEvaluationResult,
  metrics: EvaluationMetric[]
): boolean {
  const scoreDistance = scoreProfileDistance(left, right, metrics)
  const feedbackSimilarity = textSimilarity(reviewerFeedbackText(left), reviewerFeedbackText(right))

  return scoreDistance <= 0.3 || (scoreDistance <= 0.6 && feedbackSimilarity >= 0.28) || feedbackSimilarity >= 0.48
}

function buildPanelDiversityRetryPrompt(input: {
  prompt: string
  judge: Judge
  similarReport: ReviewerEvaluationResult
  metrics: EvaluationMetric[]
  retryNumber: number
}): string {
  const metricList = input.metrics
    .map((metric) => `- ${metric.id}: ${metric.name}`)
    .join('\n')
  const similarScores = JSON.stringify(input.similarReport.criterion_scores, null, 2)
  const similarFeedback = [
    `Comments: ${input.similarReport.comments}`,
    `Strengths: ${input.similarReport.pros.join(' | ')}`,
    `Concerns: ${input.similarReport.cons.join(' | ')}`,
    `Recommendations: ${input.similarReport.recommendations.join(' | ')}`,
  ].join('\n')

  return `${input.prompt}

Panel diversity retry ${input.retryNumber} for ${input.judge.name}:
- Your prior evaluation was too similar to another evaluator's output. Re-evaluate from your own role, expertise, focus areas, strategy, personality, strictness, and risk posture.
- Do not create random disagreement. If the evidence supports the same score, the score may stay close, but your reasoning, strengths, concerns, and recommendations must be clearly different and specific to your evaluator lens.
- If your specialty changes the bar for any criterion, adjust the score accordingly using evidence from the submission.
- Focus on evidence the other evaluator is less likely to prioritize.
- Do not reuse the same recommendation wording or generic advice from the other evaluator. Produce action items that only your evaluator role would naturally emphasize.
- Your pros, cons, and recommendations should not be interchangeable with the other evaluator's. If they are interchangeable, the review has failed.

Other evaluator already covered this angle:
Evaluator: ${input.similarReport.judge.name} (${input.similarReport.judge.title || 'Evaluator'})
Scores:
${similarScores}
Feedback:
${similarFeedback}

Your criteria:
${metricList}

Return a fresh JSON evaluation. Make it impossible to confuse your review with ${input.similarReport.judge.name}'s review.`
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

function buildReviewerResult(input: ReviewerBuildInput): ReviewerEvaluationResult {
  const rawObject = input.raw && typeof input.raw === 'object' ? input.raw as { criterion_reasoning?: unknown } : {}
  const calibratedScores = applyJudgeScoreCalibration(input.parsed.scores, input.judge, input.settings.evaluation_metrics)
  const overallScore = Number(calculateWeightedScore(calibratedScores, input.settings.evaluation_metrics).toFixed(2))
  const passFail = overallScore >= calculatePassingScoreThreshold(input.settings.evaluation_metrics)
  const provider = resolveReviewerProvider(input.settings.default_llm_provider)
  const model = resolveReviewerModel(provider)

  return {
    judge: input.judge,
    overall_score: overallScore,
    pass_fail: passFail,
    recommend_vote: passFail ? 'Y' : 'N',
    criterion_scores: calibratedScores,
    subscores: input.parsed.subscores,
    evidence_ledger: input.parsed.evidence_ledger,
    criterion_reasoning:
      rawObject.criterion_reasoning && typeof rawObject.criterion_reasoning === 'object'
        ? rawObject.criterion_reasoning as Record<string, string>
        : {},
    comments: input.parsed.comments,
    rejection_reasons: passFail ? [] : input.parsed.rejection_reasons,
    pros: input.parsed.pros,
    cons: input.parsed.cons,
    recommendations: input.parsed.recommendations,
    prompt_used: input.promptUsed,
    raw_response: {
      provider,
      model,
      computed_from_subscores: Object.keys(input.parsed.subscores).length > 0,
      subscores: input.parsed.subscores,
      evidence_ledger: input.parsed.evidence_ledger,
      response: input.raw,
    },
  }
}

async function diversifyReviewerPanel(input: {
  reports: ReviewerEvaluationResult[]
  schema: unknown
  settings: EffectiveEvaluationSettings
}): Promise<ReviewerEvaluationResult[]> {
  const reports = [...input.reports]
  const retryCounts = new Map<string, number>()

  for (let currentIndex = 1; currentIndex < reports.length; currentIndex += 1) {
    let current = reports[currentIndex]
    let similarIndex = reports.findIndex((candidate, candidateIndex) =>
      candidateIndex < currentIndex &&
      reportsAreTooSimilar(current, candidate, input.settings.evaluation_metrics)
    )

    while (similarIndex >= 0) {
      const retryCount = retryCounts.get(current.judge.judge_id) || 0
      if (retryCount >= 2) break

      const retryPrompt = buildPanelDiversityRetryPrompt({
        prompt: current.prompt_used,
        judge: current.judge,
        similarReport: reports[similarIndex],
        metrics: input.settings.evaluation_metrics,
        retryNumber: retryCount + 1,
      })

      try {
        const retryResult = await runReviewerAttempt({
          prompt: retryPrompt,
          schema: input.schema,
          settings: input.settings,
        })
        reports[currentIndex] = buildReviewerResult({
          judge: current.judge,
          raw: retryResult.raw,
          parsed: retryResult.parsed,
          promptUsed: retryPrompt,
          settings: input.settings,
        })
        retryCounts.set(current.judge.judge_id, retryCount + 1)
        current = reports[currentIndex]
        similarIndex = reports.findIndex((candidate, candidateIndex) =>
          candidateIndex < currentIndex &&
          reportsAreTooSimilar(current, candidate, input.settings.evaluation_metrics)
        )
      } catch (error) {
        console.warn(`[evaluation-agent] Panel diversity retry failed for judge ${current.judge.judge_id}.`, error)
        break
      }
    }
  }

  return reports
}

export async function runReviewerPanel(input: {
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): Promise<ReviewerEvaluationResult[]> {
  const schema = generateEvaluationSchema(input.settings.evaluation_metrics, input.settings.rejection_reasons)

  const reports = await Promise.all(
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

      return buildReviewerResult({
        judge,
        raw,
        parsed,
        promptUsed,
        settings: input.settings,
      })
    })
  )

  return diversifyReviewerPanel({
    reports,
    schema,
    settings: input.settings,
  })
}
