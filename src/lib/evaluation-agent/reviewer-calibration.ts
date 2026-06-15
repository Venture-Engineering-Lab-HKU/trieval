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
  const text = textParts(judge)

  if (keywordScore(text, ['climate', 'science', 'scientific', 'environmental', 'accuracy', 'factual']) > 0) {
    if (riskTolerance <= 2 || personality.includes('skeptical') || personality.includes('strict')) {
      return 'evidence-skeptical: penalize unsupported factual claims, vague causal chains, and misleading simplifications'
    }
    if (riskTolerance >= 5) {
      return 'interpretation-tolerant: allow reasonable student-level simplifications, but still flag claims not supported by the artifact'
    }
    return 'evidence-balanced: reward clear science communication while flagging factual uncertainty separately'
  }

  if (keywordScore(text, ['visual', 'design', 'communication', 'infographic', 'audience', 'readability']) > 0) {
    if (riskTolerance <= 2 || personality.includes('strict')) {
      return 'communication-skeptical: penalize clutter, unclear hierarchy, unreadable labels, and decorative visuals that do not explain the message'
    }
    if (riskTolerance >= 5) {
      return 'communication-tolerant: reward memorable visual storytelling, but still identify readability and flow problems'
    }
    return 'communication-balanced: weigh audience clarity, originality, and readability without ignoring scientific meaning'
  }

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

  if (keywordScore(text, ['climate', 'environmental', 'science', 'scientific', 'accuracy', 'factual']) > 0) {
    lenses.push('Prioritize factual accuracy, terminology, causal logic, and whether the central claim is supported by visible evidence.')
  }

  if (keywordScore(text, ['visual', 'design', 'infographic', 'communication', 'audience', 'readability', 'hierarchy']) > 0) {
    lenses.push('Prioritize visual hierarchy, reader flow, readability, audience fit, and whether visual choices clarify the message rather than decorate it.')
  }

  if (keywordScore(text, ['teaching', 'undergraduate', 'assessment', 'rubric', 'instructor', 'student']) > 0) {
    lenses.push('Frame feedback as instructor-usable grading comments with concrete next steps a student could apply.')
  }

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

function describeExperience(judge: Judge): string {
  const level = judge.traits?.experience_level ?? 3
  if (level >= 5) return 'expert-level: identify subtle issues, hidden assumptions, and high-quality evidence.'
  if (level >= 4) return 'senior-level: make precise distinctions and avoid generic feedback.'
  if (level <= 2) return 'junior-level: focus on the clearest visible evidence and avoid overclaiming.'
  return 'mid-level: balance precision with practical, understandable feedback.'
}

function formatList(values: string[] | undefined): string {
  const filtered = (values || []).map((value) => value.trim()).filter(Boolean)
  return filtered.length > 0 ? filtered.join(', ') : 'General'
}

function describeRoleSpecificOutputRules(judge: Judge): string {
  const text = textParts(judge)
  const rules: string[] = []

  if (keywordScore(text, ['science', 'scientific', 'accuracy', 'climate', 'environmental', 'factual']) > 0) {
    rules.push('For strengths/concerns/recommendations, prioritize factual accuracy, evidence quality, terminology, causal chains, source support, and climate-system explanation. Mention layout only when it creates scientific misunderstanding.')
    rules.push('For scoring, apply a specialist bar to the scientific criterion. If factual claims are unsupported, vague, overgeneralized, or causally weak, your scientific score should usually be stricter than a generalist or design-focused evaluator.')
  }

  if (keywordScore(text, ['visual', 'design', 'infographic', 'communication', 'audience', 'readability', 'hierarchy']) > 0) {
    rules.push('For strengths/concerns/recommendations, prioritize visual hierarchy, reader path, grouping, spacing, typography, chart/icon clarity, message salience, and public-audience comprehension. Mention science only when a visual choice makes the message misleading.')
    rules.push('For scoring, apply a specialist bar to the visual/originality/communication criterion. If the layout is cluttered, hierarchy is weak, or the main message is hard to find, your visual score should usually be stricter than a generalist or science-focused evaluator.')
  }

  if (keywordScore(text, ['teaching', 'undergraduate', 'assessment', 'rubric', 'instructor', 'student', 'grader']) > 0) {
    rules.push('For strengths/concerns/recommendations, synthesize across rubric categories and phrase feedback as grading comments an instructor could give to a student.')
    rules.push('For scoring, act as the balanced official rubric anchor. Do not simply mirror the science specialist or the visual specialist; weigh both categories according to the assignment weights and instructor expectations.')
  }

  if (rules.length === 0) {
    rules.push('For strengths/concerns/recommendations, emphasize the evidence types most aligned with your expertise and strategy rather than generic rubric restatement.')
  }

  return rules.join('\n- ')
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
  const focusAreas = formatList(input.judge.traits?.industry_focus)
  const authoringMode = input.judge.traits?.authoring_mode === 'prompt' ? 'prompt mode' : 'form mode'

  return `Judge-specific scoring calibration:
- You are evaluating in ${authoringMode}.
- Judge profile fields are binding instructions, not decorative metadata:
  - Role/title: ${input.judge.title || 'Evaluator'}
  - Background/firm: ${input.judge.firm || 'Not specified'}
  - Expertise: ${input.judge.expertise || 'General'}
  - Focus areas: ${focusAreas}
  - Strategy/scoring preferences: ${input.judge.investment_strategy || 'Balanced evaluation'}
  - Personality/tone: ${input.judge.personality || 'Analytical'}
  - Experience posture: ${describeExperience(input.judge)}
- Use the strategy/scoring preferences to decide what evidence matters most, what to penalize, and what to recommend.
- Use expertise and focus areas as the reviewer lens. If two evaluators have different focus areas, their concerns and recommendations should differ.
- Use personality/tone to shape the wording and the type of concerns raised, while still staying evidence-based.
- Role-specific output rules:
- ${describeRoleSpecificOutputRules(input.judge)}
- Your baseline scoring posture is ${strictness}; your risk posture is ${riskPosture}.
- Your highest-priority dimensions for this review are: ${highPriority}.
- Your lower-priority dimensions are: ${lowPriority}. Lower priority does not mean ignore them; it means they should not dominate your final view unless the evidence is unusually strong or weak.
- ${expectedRange}
- Personality lens:
- ${describePersonalityLens(input.judge)}
- Your strengths, concerns, and recommendations must reflect your role, expertise, focus areas, strategy, and personality. Do not write generic comments that another evaluator with a different profile would likely write.
- Before returning JSON, compare the best-supported criterion with the weakest-supported criterion. If one criterion has substantially stronger evidence, separate their scores clearly. On this rubric, that will often mean a gap of ${meaningfulGap}.
- Close scores are acceptable only when the submission is genuinely even across the criteria. Do not make scores close just because the overall submission feels average.
- Do not copy another judge's likely view. You are evaluating from your own bar.`
}
