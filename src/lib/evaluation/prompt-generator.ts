import type { EvaluationMetric, EvaluationSubcriterion, Judge } from '../types'

function getMetricRange(metric?: EvaluationMetric): { min: number; max: number } {
  const min = Number(metric?.min_score ?? 1)
  const max = Number(metric?.max_score ?? 10)
  return {
    min: Number.isFinite(min) ? min : 1,
    max: Number.isFinite(max) && max > min ? max : 10,
  }
}

function getMetricScoreStep(metric?: EvaluationMetric): number | null {
  const step = Number(metric?.score_step ?? 0.1)
  return Number.isFinite(step) && step > 0 ? step : 0.1
}

function metricPrefersIntegerScores(): boolean {
  return false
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

  return metricPrefersIntegerScores() ? Math.round(clamped) : Number(clamped.toFixed(2))
}

function normalizeId(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
}

function defaultSubcriteria(metric: EvaluationMetric): EvaluationSubcriterion[] {
  return [
    {
      id: 'criterion_fulfillment',
      name: 'Criterion fulfillment',
      description: metric.description || `How fully the submission satisfies ${metric.name} using visible evidence.`,
      weight: 100,
    },
  ]
}

function metricSubcriteria(metric: EvaluationMetric): EvaluationSubcriterion[] {
  const rawSubcriteria = Array.isArray(metric.subcriteria) ? metric.subcriteria : []
  const normalized = rawSubcriteria
    .map((subcriterion, index) => ({
      id: normalizeId(subcriterion.id || subcriterion.name || `subcriterion_${index + 1}`),
      name: subcriterion.name || subcriterion.id || `Subcriterion ${index + 1}`,
      description: subcriterion.description || `Evidence quality for ${subcriterion.name || metric.name}`,
      weight: Number.isFinite(Number(subcriterion.weight)) ? Number(subcriterion.weight) : undefined,
    }))
    .filter((subcriterion) => subcriterion.id && subcriterion.name)

  return normalized.length > 0 ? normalized : defaultSubcriteria(metric)
}

function subcriterionWeights(subcriteria: EvaluationSubcriterion[]): Record<string, number> {
  const everySubcriterionHasWeight = subcriteria.every((item) => {
    const weight = Number(item.weight)
    return Number.isFinite(weight) && weight > 0
  })
  const explicitTotal = subcriteria.reduce((sum, item) => {
    const weight = Number(item.weight)
    return Number.isFinite(weight) && weight > 0 ? sum + weight : sum
  }, 0)

  if (everySubcriterionHasWeight && explicitTotal > 0) {
    return Object.fromEntries(
      subcriteria.map((item) => {
        const weight = Number(item.weight)
        return [item.id, Number.isFinite(weight) && weight > 0 ? weight : 0]
      })
    )
  }

  const equalWeight = subcriteria.length > 0 ? 1 / subcriteria.length : 0
  return Object.fromEntries(subcriteria.map((item) => [item.id, equalWeight]))
}

function scoreFromSubscores(
  metric: EvaluationMetric,
  subcriteria: EvaluationSubcriterion[],
  subscores: Record<string, number>
): number | null {
  if (subcriteria.length === 0) return null
  const weights = subcriterionWeights(subcriteria)
  let weightedSum = 0
  let totalWeight = 0

  for (const subcriterion of subcriteria) {
    const rawScore = subscores[subcriterion.id]
    if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) return null
    const weight = weights[subcriterion.id] ?? 0
    weightedSum += Math.max(0, Math.min(4, rawScore)) * weight
    totalWeight += weight
  }

  if (totalWeight <= 0) return null
  const { min, max } = getMetricRange(metric)
  const normalized = weightedSum / totalWeight / 4
  return normalizeMetricScore(metric, min + (max - min) * normalized)
}

const LANGUAGE_HANDLING_ADDENDUM = `Language handling:
- The submission content may be in Chinese or mixed Chinese/English.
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
  const passThreshold = calculatePassingScoreThreshold(metrics)
  const scoreStepSummary = Array.from(
    new Set(metrics.map((metric) => getMetricScoreStep(metric)).filter((step): step is number => step !== null))
  )
  const scoreIncrementRule = scoreStepSummary.length === 0
    ? ''
    : `\n- Use these score increments when assigning criterion scores: ${scoreStepSummary.map((step) => `${step}`).join(', ')}.`
  const scoreAnchors = `- Use each criterion's configured score range, increment, and anchors exactly as rendered in the rubric.
- The minimum score means the criterion is absent, contradicted, or wholly unsupported.
- A score near the lower quarter means materially below the bar with major gaps.
- A midpoint score means partially successful or borderline, with meaningful strengths and weaknesses.
- A score near the upper quarter means strong, credible, and well supported.
- The maximum score is rare but valid when the criterion is outstanding and fully supported, even if another criterion is weaker.`
  const rejectionReasonRule =
    rejectionReasons.length > 0
      ? `- If you return "fail", include one or more exact rejection reasons from this list only: ${rejectionReasons.map((reason) => `"${reason}"`).join(', ')}.`
      : '- If you return "fail", make the failure case explicit in the comments and weaknesses.'

  return `Scoring calibration and decision rules:
${scoreAnchors}
- Evaluate as this specific judge, using your stated expertise, personality, and evaluation priorities as your bar. Judges with different roles or specialist lenses should not automatically value the same evidence equally.
- Apply your own evidence priorities before assigning scores. Be stricter where the submission is weak against your specialist bar; reward unusually strong evidence clearly.
- Score each criterion independently based only on evidence relevant to that criterion.
- Do not start from an overall impression and then copy similar scores across all criteria.
- It is valid for the same submission to score very high on one rubric group and much lower on another when the evidence differs.
- Missing or weak evidence should reduce only the affected criterion, not automatically all criteria.
- Before finalizing, silently check whether any criterion is materially stronger or weaker than the others. If yes, reflect that in the numbers.
- If all scores end up in a very narrow band, keep that only when the evidence is genuinely uniform across every criterion and there is no criterion-specific strength or weakness.
- Do not artificially spread scores, add randomness, or force disagreement. The goal is decisive evidence-based scoring, not manufactured variance.
- Do not avoid top-end scores just because they are rare. Use them when a criterion has specific, exceptional evidence.
- Reward evidence, clarity, and genuine criterion fulfillment. Do not give high scores for polish or stated intent alone.
- First identify criterion evidence, missing evidence, risks, and 0-4 subratings. Criterion scores are then computed from those subratings, and the weighted overall score and pass/fail outcome are derived mechanically from the criterion scores.
- Do not back-solve criterion scores to force a desired pass/fail result.
- The passing bar is ${passThreshold} on this rubric (equivalent to 55/100).
- If the submission has major unresolved weaknesses, use low scores freely.
${scoreIncrementRule}
${rejectionReasonRule}`
}

/**
 * Generate a list of criteria from metrics
 */
export function generateCriteriaList(metrics: EvaluationMetric[]): string {
  return [...metrics]
    .sort((a, b) => a.order - b.order)
    .map((m) => {
      const { min, max } = getMetricRange(m)
      const scoreStep = getMetricScoreStep(m)
      const subcriteria = metricSubcriteria(m)
        .map((subcriterion) => {
          const weightText = typeof subcriterion.weight === 'number' ? `, weight ${subcriterion.weight}` : ''
          return `   - ${subcriterion.id}: ${subcriterion.name}${weightText} - ${subcriterion.description}`
        })
        .join('\n')
      const evidenceRequirements = m.evidence_requirements?.length
        ? `\n   Evidence requirements: ${m.evidence_requirements.join('; ')}`
        : ''
      const scoreAnchors = m.score_anchors?.length
        ? `\n   Score anchors: ${m.score_anchors.map((anchor) => `${anchor.score}=${anchor.label} - ${anchor.description}`).join('; ')}`
        : ''
      return `${m.order}. **${m.name}** (${m.weight}% weight): ${m.description}
   Score range: ${min}-${max}${scoreStep ? ` in ${scoreStep} increments` : ''}
   Subcriteria to rate from 0-4:
${subcriteria}${evidenceRequirements}${scoreAnchors}`
    })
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
  const judgeDisplayName = judge.role_label ? `${judge.name} (${judge.role_label})` : judge.name
  const placeholderMap: Record<string, string> = {
    judge_name: judgeDisplayName || 'Anonymous Judge',
    judge_role: judge.role_label || '',
    judge_title: judge.title || 'Evaluator',
    judge_firm: judge.firm || 'Not specified',
    judge_years: String(judge.years_in_vc || 0),
    judge_expertise: judge.expertise || 'General evaluation',
    judge_personality: judge.personality || 'Analytical',
    judge_investment_strategy: judge.investment_strategy || 'Apply the active rubric using visible evidence',
    judge_traits: JSON.stringify(judge.traits || {}),
    judge_prompt: judgePromptOverride || 'No additional judge-specific instruction provided.',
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

  if (judgePromptOverride.length > 0 && !template.includes('{{judge_prompt}}')) {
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
        `    "${m.id}": "one short sentence explaining the score for ${m.name.toLowerCase()} based on submission evidence"`
    )
    .join(',\n')
  const subscoreBlocks = metrics
    .map((m) => {
      const subcriteria = metricSubcriteria(m)
      const subScores = subcriteria
        .map((subcriterion, index) => {
          const example = [3, 1, 2, 0, 4][index % 5]
          return `      "${subcriterion.id}": ${example}`
        })
        .join(',\n')
      return `    "${m.id}": {
${subScores}
    }`
    })
    .join(',\n')
  const evidenceLedger = metrics
    .map((m) => {
      return `    "${m.id}": {
      "supporting_evidence": ["specific evidence visible in the submission"],
      "missing_evidence": ["important evidence not found"],
      "risk_flags": ["criterion-specific risk or unsupported claim"],
      "confidence": "medium"
    }`
    })
    .join(',\n')

  const rejectionReasonsExample = rejectionReasons.length > 0
    ? `\n  "rejection_reasons": [] (if passing) or one or more of: ${rejectionReasons.map(r => `"${r}"`).join(', ')},`
    : `\n  "rejection_reasons": [],`

  return `{
  "evidence_ledger": {
${evidenceLedger}
  },
  "subscores": {
${subscoreBlocks}
  },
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
  subscores: Record<string, Record<string, number>>
  evidence_ledger: Record<string, {
    supporting_evidence: string[]
    missing_evidence: string[]
    risk_flags: string[]
    confidence: 'low' | 'medium' | 'high'
  }>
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
    const subscores: Record<string, Record<string, number>> = {}
    const evidence_ledger: Record<string, {
      supporting_evidence: string[]
      missing_evidence: string[]
      risk_flags: string[]
      confidence: 'low' | 'medium' | 'high'
    }> = {}
    for (const metric of expectedMetrics) {
      const subcriteria = metricSubcriteria(metric)
      const rawSubscores = parsed.subscores?.[metric.id]
      const metricSubscores: Record<string, number> = {}
      let hasCompleteSubscores = false
      if (rawSubscores && typeof rawSubscores === 'object') {
        hasCompleteSubscores = subcriteria.every((subcriterion) => {
          const subscore = rawSubscores[subcriterion.id]
          return typeof subscore === 'number' && Number.isFinite(subscore)
        })

        for (const subcriterion of subcriteria) {
          const subscore = rawSubscores[subcriterion.id]
          if (typeof subscore !== 'number' || !Number.isFinite(subscore)) continue
          metricSubscores[subcriterion.id] = Math.max(0, Math.min(4, subscore))
        }
        if (Object.keys(metricSubscores).length > 0) {
          subscores[metric.id] = metricSubscores
        }
      }

      const computedScore = hasCompleteSubscores
        ? scoreFromSubscores(metric, subcriteria, metricSubscores)
        : null
      if (computedScore !== null) {
        scores[metric.id] = computedScore
      } else if (parsed.scores && metric.id in parsed.scores) {
        const score = parsed.scores[metric.id]
        if (typeof score !== 'number' || isNaN(score)) {
          throw new Error(`Invalid score for ${metric.id}: ${score}`)
        }
        scores[metric.id] = normalizeMetricScore(metric, score)
      } else {
        // Do NOT default to 4 - throw error if score is missing
        throw new Error(`Missing score for criterion: ${metric.id}`)
      }

      const rawLedger = parsed.evidence_ledger?.[metric.id]
      const confidence = rawLedger?.confidence === 'low' || rawLedger?.confidence === 'medium' || rawLedger?.confidence === 'high'
        ? rawLedger.confidence
        : 'medium'
      evidence_ledger[metric.id] = {
        supporting_evidence: Array.isArray(rawLedger?.supporting_evidence)
          ? rawLedger.supporting_evidence.filter((item: unknown): item is string => typeof item === 'string')
          : [],
        missing_evidence: Array.isArray(rawLedger?.missing_evidence)
          ? rawLedger.missing_evidence.filter((item: unknown): item is string => typeof item === 'string')
          : [],
        risk_flags: Array.isArray(rawLedger?.risk_flags)
          ? rawLedger.risk_flags.filter((item: unknown): item is string => typeof item === 'string')
          : [],
        confidence,
      }
    }

    // Parse rejection_reasons — only keep values that are in the allowed list (if provided)
    const rawReasons = Array.isArray(parsed.rejection_reasons) ? parsed.rejection_reasons : []
    const rejection_reasons: string[] = allowedRejectionReasons.length > 0
      ? rawReasons.filter((r: unknown) => typeof r === 'string' && allowedRejectionReasons.includes(r))
      : rawReasons.filter((r: unknown) => typeof r === 'string')

    return {
      scores,
      subscores,
      evidence_ledger,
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
  const subscoreProperties: Record<string, {
    type: 'object'
    properties: Record<string, { type: 'number'; minimum: number; maximum: number; description: string }>
    required: string[]
    additionalProperties: false
    description: string
  }> = {}
  const evidenceLedgerProperties: Record<string, {
    type: 'object'
    properties: {
      supporting_evidence: { type: 'array'; items: { type: 'string' }; description: string }
      missing_evidence: { type: 'array'; items: { type: 'string' }; description: string }
      risk_flags: { type: 'array'; items: { type: 'string' }; description: string }
      confidence: { type: 'string'; enum: string[]; description: string }
    }
    required: string[]
    additionalProperties: false
    description: string
  }> = {}
  metrics.forEach(m => {
    const { min, max } = getMetricRange(m)
    const subcriteria = metricSubcriteria(m)
    const subscoreMetricProperties: Record<string, { type: 'number'; minimum: number; maximum: number; description: string }> = {}
    subcriteria.forEach((subcriterion) => {
      subscoreMetricProperties[subcriterion.id] = {
        type: 'number',
        minimum: 0,
        maximum: 4,
        description: `0-4 anchored subscore for ${m.name} / ${subcriterion.name}: ${subcriterion.description}`,
      }
    })
    scoreProperties[m.id] = {
      type: metricPrefersIntegerScores() ? 'integer' : 'number',
      description: `Computed criterion score for ${m.name} on the fixed ${min}-${max} scale with 0.1 increments. Return your best estimate; the platform will recompute this from subscores.`,
      minimum: min,
      maximum: max
    }
    criterionReasoningProperties[m.id] = {
      type: 'string',
      description: `One short sentence explaining the score for ${m.name} using submission evidence.`,
    }
    subscoreProperties[m.id] = {
      type: 'object',
      properties: subscoreMetricProperties,
      required: subcriteria.map((subcriterion) => subcriterion.id),
      additionalProperties: false,
      description: `Subscores for ${m.name}. Use 0=absent/contradicted, 1=weak/generic, 2=partially supported, 3=credible/specific, 4=strong/differentiated.`,
    }
    evidenceLedgerProperties[m.id] = {
      type: 'object',
      properties: {
        supporting_evidence: {
          type: 'array',
          items: { type: 'string' },
          description: `Specific visible evidence supporting ${m.name}.`,
        },
        missing_evidence: {
          type: 'array',
          items: { type: 'string' },
          description: `Important evidence missing for ${m.name}.`,
        },
        risk_flags: {
          type: 'array',
          items: { type: 'string' },
          description: `Criterion-specific risks, weak assumptions, or unsupported claims for ${m.name}.`,
        },
        confidence: {
          type: 'string',
          enum: ['low', 'medium', 'high'],
          description: `Confidence in this criterion judgment based on evidence quality.`,
        },
      },
      required: ['supporting_evidence', 'missing_evidence', 'risk_flags', 'confidence'],
      additionalProperties: false,
      description: `Evidence ledger for ${m.name}.`,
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
      evidence_ledger: {
        type: 'object',
        properties: evidenceLedgerProperties,
        required: metrics.map(m => m.id),
        additionalProperties: false,
        description: 'Criterion-specific evidence used before scoring.'
      },
      subscores: {
        type: 'object',
        properties: subscoreProperties,
        required: metrics.map(m => m.id),
        additionalProperties: false,
        description: 'Anchored 0-4 subratings that the platform uses to compute final criterion scores.'
      },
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
    required: ['evidence_ledger', 'subscores', 'scores', 'criterion_reasoning', 'comments', 'rejection_reasons', 'pros', 'cons', 'recommendations', 'decision'],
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
