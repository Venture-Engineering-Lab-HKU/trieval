import { EvaluationMetric, Judge } from './types'

function getMetricRange(metric: EvaluationMetric): { min: number; max: number } {
  const min = metric.min_score ?? 1
  const max = metric.max_score ?? 7 // Backward-compatible default for historical configs
  return { min, max }
}

const LANGUAGE_HANDLING_ADDENDUM = `Language handling:
- The deck content may be in Chinese or mixed Chinese/English.
- Translate internally as needed, but keep ALL output fields in English.
- Preserve numeric facts exactly when translating.`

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
  guidancePrompt: string = ''
): string {
  const criteriaList = generateCriteriaList(metrics)

  // Generate example JSON with actual criterion IDs
  const exampleScoresJson = generateExampleScoresJson(metrics)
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

  return prompt
}

/**
 * Generate example JSON scores object with actual criterion IDs
 */
function generateExampleScoresJson(metrics: EvaluationMetric[]): string {
  const exampleScores = metrics
    .map(m => {
      const { min, max } = getMetricRange(m)
      const midpoint = Number(((min + max) / 2).toFixed(1))
      return `    "${m.id}": ${midpoint}`
    })
    .join(',\n')

  return `{
  "scores": {
${exampleScores}
  },
  "pros": ["strength 1", "strength 2", "strength 3"],
  "cons": ["weakness 1", "weakness 2", "weakness 3"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "brief 2-3 sentence summary",
  "decision": "pass"
}`
}

/**
 * Parse LLM response for dynamic criteria
 */
export function parseDynamicEvaluation(
  response: string,
  expectedMetrics: EvaluationMetric[]
): {
  scores: Record<string, number>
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
        const { min, max } = getMetricRange(metric)
        scores[metric.id] = Math.max(min, Math.min(max, Number(score)))
      } else {
        // Do NOT default to 4 - throw error if score is missing
        throw new Error(`Missing score for criterion: ${metric.id}`)
      }
    }

    return {
      scores,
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
export function generateEvaluationSchema(metrics: EvaluationMetric[]) {
  const scoreProperties: Record<
    string,
    { type: 'number'; description: string; minimum: number; maximum: number }
  > = {}
  metrics.forEach(m => {
    const { min, max } = getMetricRange(m)
    scoreProperties[m.id] = {
      type: 'number',
      description: `Score for ${m.name} (${min}-${max} scale): ${m.description}`,
      minimum: min,
      maximum: max
    }
  })

  return {
    type: 'object',
    properties: {
      scores: {
        type: 'object',
        properties: scoreProperties,
        required: metrics.map(m => m.id),
        additionalProperties: false
      },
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
    required: ['scores', 'pros', 'cons', 'recommendations', 'decision'],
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
