import { EvaluationMetric, Judge } from './types'

function getMetricRange(metric: EvaluationMetric): { min: number; max: number } {
  const inferredMax = metric.max_score ?? 7
  const min = metric.min_score ?? (inferredMax >= 10 ? 0 : 1)
  const max = metric.max_score ?? 7 // Backward-compatible default for historical configs
  return { min, max }
}

function getMetricScoreStep(metric: EvaluationMetric): number | null {
  const step = Number(metric.score_step)
  if (Number.isFinite(step) && step > 0) return step

  const { min, max } = getMetricRange(metric)
  if (min === 0 && max === 10) return 0.1

  return null
}

function metricPrefersIntegerScores(metric: EvaluationMetric): boolean {
  const scoreStep = getMetricScoreStep(metric)
  if (scoreStep !== null) return scoreStep >= 1

  const { min, max } = getMetricRange(metric)
  return Number.isInteger(min) && Number.isInteger(max)
}

function normalizeMetricScore(metric: EvaluationMetric, score: number): number {
  const { min, max } = getMetricRange(metric)
  const clamped = Math.max(min, Math.min(max, Number(score)))
  const scoreStep = getMetricScoreStep(metric)

  if (scoreStep !== null) {
    const decimals = scoreStep.toString().includes('.')
      ? scoreStep.toString().split('.')[1]?.length ?? 0
      : 0
    const stepped = min + Math.round((clamped - min) / scoreStep) * scoreStep
    return Number(Math.max(min, Math.min(max, stepped)).toFixed(Math.min(Math.max(decimals, 0), 4)))
  }

  return metricPrefersIntegerScores(metric) ? Math.round(clamped) : Number(clamped.toFixed(2))
}

const LANGUAGE_HANDLING_ADDENDUM = `Language handling:
- The deck content may be in Chinese or mixed Chinese/English.
- Translate internally as needed, but keep ALL output fields in English.
- Preserve numeric facts exactly when translating.`

function getOverallScoreRange(metrics: EvaluationMetric[]): { min: number; max: number } {
  if (metrics.length === 0) {
    return { min: 0, max: 10 }
  }

  let weightedMin = 0
  let weightedMax = 0
  let totalWeight = 0

  for (const metric of metrics) {
    const { min, max } = getMetricRange(metric)
    weightedMin += min * metric.weight
    weightedMax += max * metric.weight
    totalWeight += metric.weight
  }

  if (totalWeight <= 0) {
    return { min: 0, max: 10 }
  }

  return {
    min: Number((weightedMin / totalWeight).toFixed(2)),
    max: Number((weightedMax / totalWeight).toFixed(2)),
  }
}

export function calculatePassingScoreThreshold(
  metrics: EvaluationMetric[],
  passingScore100: number = 55
): number {
  const normalizedThreshold = Math.max(0, Math.min(1, passingScore100 / 100))
  const { min, max } = getOverallScoreRange(metrics)
  return Number((min + (max - min) * normalizedThreshold).toFixed(2))
}

function buildScoreCalibrationAddendum(
  metrics: EvaluationMetric[],
  rejectionReasons: string[]
): string {
  const ranges = metrics.map(getMetricRange)
  const scaleMin = ranges.length > 0 ? Math.min(...ranges.map((range) => range.min)) : 0
  const scaleMax = ranges.length > 0 ? Math.max(...ranges.map((range) => range.max)) : 10
  const passThreshold = calculatePassingScoreThreshold(metrics)
  const usesWholeNumbers = metrics.every(metricPrefersIntegerScores)
  const scoreStepSummary = Array.from(
    new Set(metrics.map((metric) => getMetricScoreStep(metric)).filter((step): step is number => step !== null))
  )
  const scoreIncrementRule = scoreStepSummary.length === 0
    ? ''
    : `\n- Use these score increments when assigning criterion scores: ${scoreStepSummary.map((step) => `${step}`).join(', ')}.`
  const scoreAnchors =
    scaleMin === 0 && scaleMax === 10
      ? `- Use the full 0-10 scale.${usesWholeNumbers ? ' Use whole-number scores only.' : ''}
- A score of 0-2 means the case is weak, unconvincing, or unsupported by evidence.
- A score of 3 means materially below the bar with major gaps.
- A score of 5 means borderline: understandable, but not yet convincing.
- A score of 7 means strong, credible, and above the normal applicant bar.
- A score of 9 means exceptional, clearly differentiated, and backed by specific evidence.
- A score of 10 is rare but valid for a truly outstanding criterion even if the overall deck is weaker.`
      : `- Use the full ${scaleMin}-${scaleMax} range.${usesWholeNumbers ? ' Use whole-number scores only.' : ''}
- Lowest scores = weak, unconvincing, or unsupported by evidence.
- Middle scores = borderline or only partially convincing.
- Highest scores = exceptional, clearly differentiated, and backed by specific evidence.
- Do not cluster scores around the midpoint by default.`
  const rejectionReasonRule =
    rejectionReasons.length > 0
      ? `- If you return "fail", include one or more exact rejection reasons from this list only: ${rejectionReasons.map((reason) => `"${reason}"`).join(', ')}.`
      : '- If you return "fail", make the failure case explicit in the comments and weaknesses.'

  return `Scoring calibration and decision rules:
${scoreAnchors}
- Evaluate as this specific judge, using your stated expertise, personality, and investment strategy as your bar. A risk-focused judge, technical judge, market judge, and founder-quality judge should not automatically value the same evidence equally.
- Apply your own evidence priorities before assigning scores. If evidence is outside your core investment bar, be stricter; if evidence is unusually strong for your bar, reward it clearly.
- Score each criterion independently based only on evidence relevant to that criterion.
- Do not start from an overall impression and then copy similar scores across all criteria.
- It is valid for the same deck to score very high on one criterion and much lower on another. For example, a deck can legitimately receive 9-10 on team competency and 3-5 on innovativeness.
- Missing or weak evidence should reduce only the affected criterion, not automatically all criteria.
- Before finalizing, silently check whether any criterion is materially stronger or weaker than the others. If yes, reflect that in the numbers.
- If all scores end up within one point of each other, keep that only when the evidence is genuinely uniform across every criterion and there is no criterion-specific strength or weakness.
- Do not artificially spread scores, add randomness, or force disagreement. The goal is decisive evidence-based scoring, not manufactured variance.
- Do not avoid high scores just because they are rare. Use 9 or 10 when a criterion has specific, exceptional evidence that would make you actively advocate for the team on that dimension.
- Reward evidence, focus, differentiation, and execution realism. Do not give high scores for vision alone.
- First assign criterion scores. After the scores are set, the weighted overall score and pass/fail outcome are derived mechanically from those scores.
- Do not back-solve criterion scores to force a desired pass/fail result.
- The passing bar is ${passThreshold} on this rubric (equivalent to 55/100).
- If the deck has major unresolved weaknesses, use low scores freely.
${scoreIncrementRule}
${rejectionReasonRule}`
}

/**
 * Generate a list of criteria from metrics
 */
export function generateCriteriaList(metrics: EvaluationMetric[]): string {
  return metrics
    .sort((a, b) => a.order - b.order)
    .map(
      (m) => `${m.order}. **${m.name}** (${m.weight}% weight): ${m.description}`
    )
    .join('\n')
}

/**
 * Generate prompt from template with dynamic placeholders
 */
export function generatePromptFromTemplate(
  template: string,
  judge: Judge,
  deckContent: string,
  metrics: EvaluationMetric[],
  guidancePrompt: string = '',
  rejectionReasons: string[] = []
): string {
  const criteriaList = generateCriteriaList(metrics)

  // Generate example JSON with actual criterion IDs
  const exampleScoresJson = generateExampleScoresJson(metrics, rejectionReasons)
  const traits = judge?.traits || {}
  const judgePromptOverride = typeof traits.prompt_override === 'string'
    ? traits.prompt_override.trim()
    : ''
  const resolvedGuidancePrompt = guidancePrompt.trim()
  const placeholderMap: Record<string, string> = {
    judge_name: judge.name || 'Anonymous Judge',
    judge_title: judge.title || 'Venture Capitalist',
    judge_firm: judge.firm || 'Venture Capital Firm',
    judge_years: String(judge.years_in_vc || 5),
    judge_expertise: judge.expertise || 'General',
    judge_personality: judge.personality || 'Analytical',
    judge_investment_strategy: judge.investment_strategy || 'Balanced growth and value',
    judge_traits: JSON.stringify(judge.traits || {}),
    criteria_list: criteriaList,
    deck_content: deckContent,
    guidance_prompt: resolvedGuidancePrompt || 'No additional global guidance provided.',
    example_scores_json: exampleScoresJson,
  }

  const replacePlaceholders = (value: string): string =>
    value.replace(/\{\{(\w+)\}\}/g, (_, placeholder: string) => {
      return placeholderMap[placeholder] ?? `{{${placeholder}}}`
    })

  // Replace all placeholders
  let prompt = replacePlaceholders(template)

  if (judgePromptOverride.length > 0) {
    const renderedJudgePrompt = replacePlaceholders(judgePromptOverride)
    prompt = `${renderedJudgePrompt}\n\n${prompt}`
  }

  if (resolvedGuidancePrompt && !template.includes('{{guidance_prompt}}')) {
    prompt = `${prompt}\n\nGlobal guidance:\n${resolvedGuidancePrompt}`
  }

  if (!prompt.includes('Language handling:')) {
    prompt = `${prompt}\n\n${LANGUAGE_HANDLING_ADDENDUM}`
  }

  if (!prompt.includes('Scoring calibration and decision rules:')) {
    prompt = `${prompt}\n\n${buildScoreCalibrationAddendum(metrics, rejectionReasons)}`
  }

  return prompt
}

/**
 * Generate example JSON scores object with actual criterion IDs
 */
function generateExampleScoresJson(metrics: EvaluationMetric[], rejectionReasons: string[] = []): string {
  const illustrativeFractions = [0.85, 0.45, 0.7, 0.3, 0.8, 0.4]
  const exampleScores = metrics
    .map((m, index) => {
      const { min, max } = getMetricRange(m)
      const fraction = illustrativeFractions[index % illustrativeFractions.length]
      const rawExample = min + (max - min) * fraction
      const exampleScore = normalizeMetricScore(m, rawExample)
      return `    "${m.id}": ${exampleScore}`
    })
    .join(',\n')
  const criterionReasoning = metrics
    .map(
      (m) =>
        `    "${m.id}": "one short sentence explaining the score for ${m.name.toLowerCase()} based on deck evidence"`
    )
    .join(',\n')

  const rejectionReasonsExample = rejectionReasons.length > 0
    ? `\n  "rejection_reasons": [] (if passing) or one or more of: ${rejectionReasons.map(r => `"${r}"`).join(', ')},`
    : `\n  "rejection_reasons": [],`

  return `{
  "scores": {
${exampleScores}
  },
  "criterion_reasoning": {
${criterionReasoning}
  },
  "comments": "one short, human-sounding summary comment in plain English",${rejectionReasonsExample}
  "pros": ["strength 1", "strength 2", "strength 3"],
  "cons": ["weakness 1", "weakness 2", "weakness 3"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "decision": "pass or fail"
}`
}

/**
 * Parse LLM response for dynamic criteria
 */
export function parseDynamicEvaluation(
  response: string,
  expectedMetrics: EvaluationMetric[],
  allowedRejectionReasons: string[] = []
): {
  scores: Record<string, number>
  comments: string
  rejection_reasons: string[]
  pros: string[]
  cons: string[]
  recommendations: string[]
  overall_assessment?: string
  decision: 'pass' | 'fail'
} {
  try {
    // Try to parse as JSON
    const parsed = typeof response === 'string' ? JSON.parse(response) : response

    // Validate all expected metrics have scores
    const scores: Record<string, number> = {}
    for (const metric of expectedMetrics) {
      if (parsed.scores && metric.id in parsed.scores) {
        const score = parsed.scores[metric.id]
        if (typeof score !== 'number' || isNaN(score)) {
          throw new Error(`Invalid score for ${metric.id}: ${score}`)
        }
        scores[metric.id] = normalizeMetricScore(metric, score)
      } else {
        // Do NOT default to 4 - throw error if score is missing
        throw new Error(`Missing score for criterion: ${metric.id}`)
      }
    }

    // Parse rejection_reasons — only keep values that are in the allowed list (if provided)
    const rawReasons = Array.isArray(parsed.rejection_reasons) ? parsed.rejection_reasons : []
    const rejection_reasons: string[] = allowedRejectionReasons.length > 0
      ? rawReasons.filter((r: unknown) => typeof r === 'string' && allowedRejectionReasons.includes(r))
      : rawReasons.filter((r: unknown) => typeof r === 'string')

    return {
      scores,
      comments: typeof parsed.comments === 'string' ? parsed.comments.trim() : '',
      rejection_reasons,
      pros: Array.isArray(parsed.pros) ? parsed.pros : [parsed.pros || 'No specific strengths identified'],
      cons: Array.isArray(parsed.cons) ? parsed.cons : [parsed.cons || 'No specific weaknesses identified'],
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations
        : [parsed.recommendations || 'No specific recommendations provided'],
      overall_assessment: parsed.overall_assessment,
      decision: parsed.decision === 'pass' ? 'pass' : 'fail',
    }
  } catch (error) {
    console.error('Failed to parse evaluation response:', error)
    // Do NOT return fake default scores - throw the error
    throw new Error(`Failed to parse LLM response: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Generate JSON schema for structured output validation
 */
export function generateEvaluationSchema(metrics: EvaluationMetric[], rejectionReasons: string[] = []) {
  const scoreProperties: Record<
    string,
    { type: 'number' | 'integer'; description: string; minimum: number; maximum: number }
  > = {}
  const criterionReasoningProperties: Record<string, { type: 'string'; description: string }> = {}
  metrics.forEach(m => {
    const { min, max } = getMetricRange(m)
    const scoreStep = getMetricScoreStep(m)
    scoreProperties[m.id] = {
      type: metricPrefersIntegerScores(m) ? 'integer' : 'number',
      description: `Score for ${m.name} (${min}-${max} scale${scoreStep ? `, ${scoreStep} increments` : ''}): ${m.description}`,
      minimum: min,
      maximum: max
    }
    criterionReasoningProperties[m.id] = {
      type: 'string',
      description: `One short sentence explaining the score for ${m.name} using deck evidence.`,
    }
  })

  const rejectionReasonsSchema = rejectionReasons.length > 0
    ? {
        type: 'array',
        items: { type: 'string', enum: rejectionReasons },
        description: 'Applicable rejection reasons when decision is fail. Must be exact strings from the provided list. Empty array if decision is pass.',
      }
    : {
        type: 'array',
        items: { type: 'string' },
        description: 'Applicable rejection reasons when decision is fail. Empty array if decision is pass.',
      }

  return {
    type: 'object',
    properties: {
      scores: {
        type: 'object',
        properties: scoreProperties,
        required: metrics.map(m => m.id),
        additionalProperties: false
      },
      criterion_reasoning: {
        type: 'object',
        properties: criterionReasoningProperties,
        required: metrics.map(m => m.id),
        additionalProperties: false,
        description: 'One short explanation per criterion showing why that criterion received its score.'
      },
      comments: {
        type: 'string',
        description: 'One short, natural, human-sounding summary comment in plain English.'
      },
      rejection_reasons: rejectionReasonsSchema,
      pros: {
        type: 'array',
        items: { type: 'string' },
        description: 'List of 3-4 specific strengths'
      },
      cons: {
        type: 'array',
        items: { type: 'string' },
        description: 'List of 3-4 specific weaknesses'
      },
      recommendations: {
        type: 'array',
        items: { type: 'string' },
        description: 'List of 3-4 actionable recommendations'
      },
      decision: {
        type: 'string',
        enum: ['pass', 'fail'],
        description: 'Investment decision'
      }
    },
    required: ['scores', 'criterion_reasoning', 'comments', 'rejection_reasons', 'pros', 'cons', 'recommendations', 'decision'],
    additionalProperties: false
  }
}

/**
 * Calculate weighted overall score from dynamic scores
 */
export function calculateWeightedScore(
  scores: Record<string, number>,
  metrics: EvaluationMetric[]
): number {
  let weightedSum = 0
  let totalWeight = 0

  for (const metric of metrics) {
    if (metric.id in scores) {
      weightedSum += scores[metric.id] * metric.weight
      totalWeight += metric.weight
    }
  }

  return totalWeight > 0 ? weightedSum / totalWeight : 4
}
