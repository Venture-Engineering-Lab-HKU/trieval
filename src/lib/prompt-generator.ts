import { EvaluationMetric, Judge } from './types'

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
  metrics: EvaluationMetric[]
): string {
  const criteriaList = generateCriteriaList(metrics)

  // Generate example JSON with actual criterion IDs
  const exampleScoresJson = generateExampleScoresJson(metrics)

  // Replace all placeholders
  const prompt = template
    .replace(/\{\{judge_name\}\}/g, judge.name || 'Anonymous Judge')
    .replace(/\{\{judge_title\}\}/g, judge.title || 'Venture Capitalist')
    .replace(/\{\{judge_firm\}\}/g, judge.firm || 'Venture Capital Firm')
    .replace(/\{\{judge_years\}\}/g, String(judge.years_in_vc || 5))
    .replace(/\{\{judge_expertise\}\}/g, judge.expertise || 'General')
    .replace(/\{\{judge_personality\}\}/g, judge.personality || 'Analytical')
    .replace(
      /\{\{judge_investment_strategy\}\}/g,
      judge.investment_strategy || 'Balanced growth and value'
    )
    .replace(
      /\{\{judge_traits\}\}/g,
      JSON.stringify(judge.traits || {})
    )
    .replace(/\{\{criteria_list\}\}/g, criteriaList)
    .replace(/\{\{deck_content\}\}/g, deckContent)
    .replace(/\{\{example_scores_json\}\}/g, exampleScoresJson)

  return prompt
}

/**
 * Generate example JSON scores object with actual criterion IDs
 */
function generateExampleScoresJson(metrics: EvaluationMetric[]): string {
  const exampleScores = metrics
    .map(m => `    "${m.id}": 5`)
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
        // Clamp to 1-7 range
        scores[metric.id] = Math.max(1, Math.min(7, Number(score)))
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
  const scoreProperties: Record<string, { type: 'number'; description: string }> = {}
  metrics.forEach(m => {
    scoreProperties[m.id] = {
      type: 'number',
      description: `Score for ${m.name} (1-7 scale): ${m.description}`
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
