import type { EvaluationMetric, Judge } from '@/lib/types'

type MetricPriority = {
  metric: EvaluationMetric
  score: number
}

function textParts(judge: Judge): string {
  return [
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
  return `${metric.name} ${metric.description}`.toLowerCase()
}

function keywordScore(source: string, words: string[]): number {
  return words.reduce((sum, word) => sum + (source.includes(word) ? 1 : 0), 0)
}

function scoreMetricPriority(metric: EvaluationMetric, judge: Judge): number {
  const judgeText = textParts(judge)
  const target = metricText(metric)
  let score = 0

  const industryFocus = judge.traits?.industry_focus || []
  for (const focus of industryFocus) {
    const normalized = focus.toLowerCase()
    if (normalized && target.includes(normalized)) {
      score += 2
    }
  }

  score += keywordScore(judgeText, target.split(/\W+/).filter((word) => word.length > 4))

  if (keywordScore(judgeText, ['technical', 'scientific', 'research', 'deep tech', 'ai', 'biotech']) > 0) {
    score += keywordScore(target, ['technical', 'research', 'development', 'defensibility', 'product'])
  }

  if (keywordScore(judgeText, ['consumer', 'creative', 'visionary', 'brand', 'design']) > 0) {
    score += keywordScore(target, ['design', 'story', 'clarity', 'customer', 'usefulness', 'innovation'])
  }

  if (keywordScore(judgeText, ['growth', 'series', 'commercial', 'market', 'revenue', 'business']) > 0) {
    score += keywordScore(target, ['market', 'business', 'revenue', 'traction', 'commercial'])
  }

  return score
}

function pickMetricNames(metrics: EvaluationMetric[], judge: Judge, direction: 'high' | 'low'): string {
  const ranked: MetricPriority[] = metrics
    .map((metric) => ({ metric, score: scoreMetricPriority(metric, judge) }))
    .sort((left, right) =>
      direction === 'high'
        ? right.score - left.score || right.metric.weight - left.metric.weight
        : left.score - right.score || right.metric.weight - left.metric.weight
    )

  return ranked
    .slice(0, Math.min(2, ranked.length))
    .map((item) => item.metric.name)
    .join(', ')
}

function describeStrictness(judge: Judge): string {
  const strictness = judge.traits?.strictness ?? 3
  const strictnessSd = Number(judge.strictness_sd ?? 0)
  if (strictness >= 5 || strictnessSd >= 0.15) return 'very strict'
  if (strictness >= 4 || strictnessSd >= 0.05) return 'strict'
  if (strictness <= 2 || strictnessSd <= -0.08) return 'lenient when evidence is promising'
  return 'balanced'
}

function describeRiskPosture(judge: Judge): string {
  const riskTolerance = judge.traits?.risk_tolerance ?? 3
  const personality = (judge.personality || '').toLowerCase()
  if (riskTolerance >= 5 || personality.includes('aggressive') || personality.includes('disruptive')) {
    return 'high-risk: reward credible upside and originality, but still penalize unsupported claims'
  }
  if (riskTolerance <= 2 || personality.includes('conservative') || personality.includes('risk-averse')) {
    return 'risk-averse: penalize missing validation, unclear economics, and execution uncertainty'
  }
  return 'balanced-risk: require evidence for both upside and execution realism'
}

function describePersonalityLens(judge: Judge): string {
  const text = textParts(judge)
  const lenses: string[] = []

  if (keywordScore(text, ['technical', 'scientific', 'research', 'phd', 'ai', 'biotech']) > 0) {
    lenses.push('Scrutinize technical depth, feasibility, defensibility, and whether the team can build what it claims.')
  }

  if (keywordScore(text, ['conservative', 'risk-averse', 'methodical', 'security', 'late-stage']) > 0) {
    lenses.push('Be tougher on vague market sizing, weak traction, regulatory risk, and missing financial logic.')
  }

  if (keywordScore(text, ['visionary', 'creative', 'disruptive', 'aggressive', 'early-stage']) > 0) {
    lenses.push('Reward differentiated insight and ambitious upside when supported by evidence; do not over-penalize early-stage incompleteness.')
  }

  if (keywordScore(text, ['analytical', 'data-driven', 'rational']) > 0) {
    lenses.push('Favor specific data, named customers, concrete experiments, and internally consistent logic over broad claims.')
  }

  if (keywordScore(text, ['operator', 'founder', 'venture building']) > 0 || judge.founder_exp) {
    lenses.push('Pay close attention to execution sequence, founder-market fit, operational detail, and next-step realism.')
  }

  return lenses.length > 0
    ? lenses.join('\n- ')
    : 'Use the stated expertise, investment focus, and personality to decide what evidence matters most.'
}

export function buildJudgeCalibrationAddendum(input: {
  judge: Judge
  metrics: EvaluationMetric[]
}): string {
  const highPriority = pickMetricNames(input.metrics, input.judge, 'high') || 'the criteria most aligned with your expertise'
  const lowPriority = pickMetricNames(input.metrics, input.judge, 'low') || 'the criteria least aligned with your expertise'
  const strictness = describeStrictness(input.judge)
  const riskPosture = describeRiskPosture(input.judge)
  const variabilityMultiplier = Number(input.judge.variability_sd_multiplier ?? 1)
  const expectedRange =
    variabilityMultiplier >= 1.1
      ? 'You are comfortable making sharper distinctions between strong and weak criteria.'
      : variabilityMultiplier <= 0.85
        ? 'You are consistent, but consistency means applying your bar precisely, not giving every criterion the same score.'
      : 'Use clear distinctions when the evidence differs by criterion.'
  const scoreMax = Math.max(...input.metrics.map((metric) => metric.max_score ?? 10), 10)
  const meaningfulGap = scoreMax >= 10 ? '2 or more points' : 'more than one point'

  return `Judge-specific scoring calibration:
- Your baseline scoring posture is ${strictness}; your risk posture is ${riskPosture}.
- Your highest-priority dimensions for this review are: ${highPriority}.
- Your lower-priority dimensions are: ${lowPriority}. Lower priority does not mean ignore them; it means they should not dominate your final view unless the evidence is unusually strong or weak.
- ${expectedRange}
- Personality lens:
- ${describePersonalityLens(input.judge)}
- Before returning JSON, compare the best-supported criterion with the weakest-supported criterion. If one criterion has substantially stronger evidence, separate their scores clearly. On this rubric, that will often mean a gap of ${meaningfulGap}.
- Close scores are acceptable only when the submission is genuinely even across the criteria. Do not make scores close just because the overall submission feels average.
- Do not copy another judge's likely view. You are evaluating from your own bar.`
}
