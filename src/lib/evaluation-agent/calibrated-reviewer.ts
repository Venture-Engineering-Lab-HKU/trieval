import {
  calculatePassingScoreThreshold,
  calculateWeightedScore,
} from '@/lib/evaluation/prompt-generator'
import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric, EvaluationScoreAnchor, Judge } from '@/lib/types'
import { evaluateReviewerPrompt, resolveReviewerModel, resolveReviewerProvider } from './reviewer-model'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

type Confidence = 'low' | 'medium' | 'high'

type CalibratedEvidenceItem = {
  supporting_evidence: string[]
  missing_evidence: string[]
  risk_flags: string[]
  standout_positive_evidence: string[]
  confidence: Confidence
}

type CalibratedEvidenceLedger = Record<string, CalibratedEvidenceItem>

type AnchorInterval = {
  lower_anchor_score: number
  upper_anchor_score: number
  position_between_anchors: number
  rationale: string
}

type AnchorScoringResponse = {
  anchor_intervals?: Record<string, AnchorInterval>
  criterion_reasoning?: Record<string, string>
  judge_specific_take?: string
  pros?: string[]
  cons?: string[]
  recommendations?: string[]
  decision?: 'pass' | 'fail'
}

type JudgeCalibrationPolicy = {
  posture: string
  highScorePermission: string
  strictAreas: string
  generousAreas: string
  evidenceStandard: string
}

function getMetricRange(metric: EvaluationMetric): { min: number; max: number } {
  return {
    min: metric.min_score ?? 1,
    max: metric.max_score ?? 10,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function normalizeMetricScore(metric: EvaluationMetric, score: number): number {
  const { min, max } = getMetricRange(metric)
  const step = Number(metric.score_step ?? 0.1)
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0.1
  const decimals = safeStep.toString().includes('.') ? safeStep.toString().split('.')[1]?.length ?? 0 : 0
  const stepped = min + Math.round((clamp(score, min, max) - min) / safeStep) * safeStep
  return Number(clamp(stepped, min, max).toFixed(Math.min(Math.max(decimals, 0), 4)))
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
}

function containsAny(source: string, words: string[]): boolean {
  return words.some((word) => source.includes(word))
}

function judgeText(judge: Judge): string {
  return normalizeText([
    judge.name,
    judge.title,
    judge.firm,
    judge.expertise,
    judge.investment_strategy,
    judge.personality,
    ...(judge.traits?.industry_focus || []),
  ].filter(Boolean).join(' '))
}

function metricText(metric: EvaluationMetric): string {
  return normalizeText(`${metric.id} ${metric.name} ${metric.description}`)
}

function defaultScoreAnchors(metric: EvaluationMetric): EvaluationScoreAnchor[] {
  const { min, max } = getMetricRange(metric)
  return [
    {
      score: min,
      label: 'No usable evidence',
      description: 'Absent, contradicted, incoherent, or not relevant to this criterion.',
    },
    {
      score: normalizeMetricScore(metric, min + (max - min) * 0.25),
      label: 'Weak',
      description: 'The deck names the topic but gives generic, thin, or mostly unsupported evidence.',
    },
    {
      score: normalizeMetricScore(metric, min + (max - min) * 0.45),
      label: 'Average / borderline',
      description: 'Understandable for the stage, but not yet convincing or differentiated.',
    },
    {
      score: normalizeMetricScore(metric, min + (max - min) * 0.68),
      label: 'Strong',
      description: 'Credible and above the normal early-stage applicant bar for this criterion.',
    },
    {
      score: normalizeMetricScore(metric, min + (max - min) * 0.83),
      label: 'Very strong',
      description: 'Top-quartile early-stage evidence; a judge would actively advocate on this criterion.',
    },
    {
      score: max,
      label: 'Exceptional',
      description: 'Rare, standout, specific evidence that is excellent for this criterion.',
    },
  ]
}

function scoreAnchors(metric: EvaluationMetric): EvaluationScoreAnchor[] {
  const anchors = Array.isArray(metric.score_anchors) && metric.score_anchors.length >= 3
    ? metric.score_anchors
    : defaultScoreAnchors(metric)

  const { min, max } = getMetricRange(metric)
  const normalized = anchors
    .map((anchor) => ({
      ...anchor,
      score: normalizeMetricScore(metric, clamp(Number(anchor.score), min, max)),
      label: anchor.label || `Score ${anchor.score}`,
      description: anchor.description || 'No anchor description provided.',
    }))
    .filter((anchor) => Number.isFinite(anchor.score))
    .sort((left, right) => left.score - right.score)

  const byScore = new Map<number, EvaluationScoreAnchor>()
  for (const anchor of normalized) byScore.set(anchor.score, anchor)
  return [...byScore.values()]
}

function formatMetricAnchors(metric: EvaluationMetric): string {
  return scoreAnchors(metric)
    .map((anchor) => `  - ${anchor.score}: ${anchor.label} - ${anchor.description}`)
    .join('\n')
}

function formatMetricCalibrationExamples(metric: EvaluationMetric): string {
  const examples = Array.isArray(metric.calibration_examples) ? metric.calibration_examples : []
  if (examples.length === 0) return 'No real deck calibration examples configured yet.'

  return examples
    .filter((example) => example.id && typeof example.score === 'number')
    .sort((left, right) => left.score - right.score)
    .slice(0, 12)
    .map((example) => {
      const evidence = example.evidence ? `\n    Evidence: ${example.evidence}` : ''
      const notes = example.notes ? `\n    Notes: ${example.notes}` : ''
      const version = example.version_label ? `\n    Version: ${example.version_label}` : ''
      return `  - ${normalizeMetricScore(metric, example.score)} (${example.label}): ${example.summary}${version}${evidence}${notes}`
    })
    .join('\n')
}

function judgeHomeTerrain(judge: Judge, metric: EvaluationMetric): boolean {
  const j = judgeText(judge)
  const m = metricText(metric)

  if (containsAny(j, ['vision', 'early stage', 'seed', 'consumer', 'creative']) && containsAny(m, ['story', 'narrative', 'market', 'innovation', 'novel', 'team'])) {
    return true
  }
  if (containsAny(j, ['financial', 'risk', 'pricing', 'unit economics', 'business model']) && containsAny(m, ['business', 'traction', 'financial', 'revenue', 'commercial'])) {
    return true
  }
  if (containsAny(j, ['technical', 'science', 'r d', 'research', 'ai', 'infrastructure']) && containsAny(m, ['technical', 'research', 'development', 'defensibility', 'product', 'innovation'])) {
    return true
  }
  if (containsAny(j, ['design', 'story', 'operator', 'customer', 'ux']) && containsAny(m, ['story', 'design', 'customer', 'clarity', 'usefulness', 'communication'])) {
    return true
  }
  if (containsAny(j, ['founder', 'operator', 'execution']) && containsAny(m, ['team', 'execution', 'milestone', 'go to market', 'operations'])) {
    return true
  }

  const focusAreas = judge.traits?.industry_focus || []
  return focusAreas.some((focus) => m.includes(normalizeText(focus)))
}

function deriveJudgePolicy(judge: Judge, metrics: EvaluationMetric[]): JudgeCalibrationPolicy {
  const text = judgeText(judge)
  const strictness = judge.traits?.strictness ?? 3
  const riskTolerance = judge.traits?.risk_tolerance ?? 3
  const homeMetrics = metrics.filter((metric) => judgeHomeTerrain(judge, metric)).map((metric) => metric.name)
  const nonHomeMetrics = metrics.filter((metric) => !judgeHomeTerrain(judge, metric)).map((metric) => metric.name)

  const posture = strictness >= 5 || containsAny(text, ['conservative', 'risk averse', 'skeptical'])
    ? 'conservative: demand specific proof before moving above strong-average scores'
    : strictness <= 2 || riskTolerance >= 5 || containsAny(text, ['visionary', 'aggressive', 'early stage'])
      ? 'upside-oriented: reward credible upside and differentiated insight earlier than a conservative judge would'
      : 'balanced: reward specific evidence and penalize missing proof without collapsing every score'

  const evidenceStandard = containsAny(text, ['financial', 'risk', 'unit economics'])
    ? 'commercial evidence, pricing logic, revenue quality, customer proof, and unit economics'
    : containsAny(text, ['technical', 'science', 'r d', 'research'])
      ? 'technical feasibility, defensibility, product maturity, and team capability to build'
      : containsAny(text, ['design', 'story', 'customer', 'operator'])
        ? 'customer pain clarity, narrative flow, visual/product clarity, and execution sequence'
        : 'the evidence that best matches this judge profile'

  return {
    posture,
    evidenceStandard,
    highScorePermission: homeMetrics.length > 0
      ? `You may award 8+ on your home terrain when the evidence is strong: ${homeMetrics.join(', ')}.`
      : 'You may award 8+ when criterion evidence is clearly strong for the stage.',
    generousAreas: homeMetrics.length > 0 ? homeMetrics.join(', ') : 'none declared',
    strictAreas: nonHomeMetrics.length > 0 ? nonHomeMetrics.join(', ') : 'none declared',
  }
}

function metricSchemaProperties(metrics: EvaluationMetric) {
  return {
    supporting_evidence: {
      type: 'array',
      items: { type: 'string' },
      description: `Specific visible evidence for ${metrics.name}.`,
    },
    missing_evidence: {
      type: 'array',
      items: { type: 'string' },
      description: `Important missing proof for ${metrics.name}.`,
    },
    risk_flags: {
      type: 'array',
      items: { type: 'string' },
      description: `Risks, unsupported claims, or contradictions for ${metrics.name}.`,
    },
    standout_positive_evidence: {
      type: 'array',
      items: { type: 'string' },
      description: `Unusually strong evidence that could justify a high score for ${metrics.name}.`,
    },
    confidence: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
      description: 'Confidence in the evidence extraction.',
    },
  } as const
}

function evidenceLedgerSchema(metrics: EvaluationMetric[]) {
  const properties = Object.fromEntries(metrics.map((metric) => [
    metric.id,
    {
      type: 'object',
      properties: metricSchemaProperties(metric),
      required: ['supporting_evidence', 'missing_evidence', 'risk_flags', 'standout_positive_evidence', 'confidence'],
      additionalProperties: false,
    },
  ]))

  return {
    type: 'object',
    properties: {
      evidence_ledger: {
        type: 'object',
        properties,
        required: metrics.map((metric) => metric.id),
        additionalProperties: false,
      },
    },
    required: ['evidence_ledger'],
    additionalProperties: false,
  }
}

function anchorScoringSchema(metrics: EvaluationMetric[]) {
  const anchorIntervalProperties = Object.fromEntries(metrics.map((metric) => {
    const anchors = scoreAnchors(metric)
    const allowedScores = anchors.map((anchor) => anchor.score)
    return [
      metric.id,
      {
        type: 'object',
        properties: {
          lower_anchor_score: {
            type: 'number',
            enum: allowedScores,
            description: `Lower bounding anchor score for ${metric.name}.`,
          },
          upper_anchor_score: {
            type: 'number',
            enum: allowedScores,
            description: `Upper bounding anchor score for ${metric.name}.`,
          },
          position_between_anchors: {
            type: 'number',
            minimum: 0,
            maximum: 1,
            description: '0 means exactly at the lower anchor; 1 means exactly at the upper anchor.',
          },
          rationale: {
            type: 'string',
            description: `Why the deck falls between these anchors for ${metric.name}.`,
          },
        },
        required: ['lower_anchor_score', 'upper_anchor_score', 'position_between_anchors', 'rationale'],
        additionalProperties: false,
      },
    ]
  }))

  const reasoningProperties = Object.fromEntries(metrics.map((metric) => [
    metric.id,
    {
      type: 'string',
      description: `One short calibrated score explanation for ${metric.name}.`,
    },
  ]))

  return {
    type: 'object',
    properties: {
      anchor_intervals: {
        type: 'object',
        properties: anchorIntervalProperties,
        required: metrics.map((metric) => metric.id),
        additionalProperties: false,
      },
      criterion_reasoning: {
        type: 'object',
        properties: reasoningProperties,
        required: metrics.map((metric) => metric.id),
        additionalProperties: false,
      },
      judge_specific_take: {
        type: 'string',
        description: 'What this judge uniquely cares about in this evaluation.',
      },
      pros: {
        type: 'array',
        items: { type: 'string' },
      },
      cons: {
        type: 'array',
        items: { type: 'string' },
      },
      recommendations: {
        type: 'array',
        items: { type: 'string' },
      },
      decision: {
        type: 'string',
        enum: ['pass', 'fail'],
      },
    },
    required: ['anchor_intervals', 'criterion_reasoning', 'judge_specific_take', 'pros', 'cons', 'recommendations', 'decision'],
    additionalProperties: false,
  }
}

function buildEvidenceExtractionPrompt(input: {
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): string {
  const metrics = input.settings.evaluation_metrics
    .map((metric) => {
      const requirements = metric.evidence_requirements?.length
        ? `\nEvidence requirements:\n${metric.evidence_requirements.map((item) => `- ${item}`).join('\n')}`
        : ''
      return `- ${metric.id}: ${metric.name} (${metric.weight}% weight). ${metric.description}${requirements}`
    })
    .join('\n')

  return `Extract criterion-specific evidence from this pitch material before any judge scores it.

Rules:
- Do not score.
- Do not infer facts not visible in the evidence.
- Separate strong evidence, missing evidence, and risk flags by criterion.
- Mark standout_positive_evidence only when the evidence could justify a high score for that criterion.
- If the material is sparse, say so in missing_evidence and use low confidence.

Criteria:
${metrics}

Pitch evidence:
${input.evidence.text}`
}

function buildAnchorScoringPrompt(input: {
  judge: Judge
  metrics: EvaluationMetric[]
  evidenceLedger: CalibratedEvidenceLedger
}): string {
  const policy = deriveJudgePolicy(input.judge, input.metrics)
  const metrics = input.metrics
    .map((metric) => `Metric ${metric.id}: ${metric.name} (${metric.weight}% weight)
Description: ${metric.description}
Anchors:
${formatMetricAnchors(metric)}
Real calibrated examples:
${formatMetricCalibrationExamples(metric)}`)
    .join('\n\n')

  const judgeDisplayName = input.judge.role_label
    ? `${input.judge.name} (${input.judge.role_label})`
    : input.judge.name

  return `You are ${judgeDisplayName}, ${input.judge.title || 'Evaluator'}.

Judge profile:
- Role label: ${input.judge.role_label || 'General evaluator'}
- Expertise: ${input.judge.expertise || 'General'}
- Personality: ${input.judge.personality || 'Analytical'}
- Strategy / scoring preference: ${input.judge.investment_strategy || 'Balanced evaluation'}
- Posture: ${policy.posture}
- Evidence standard: ${policy.evidenceStandard}
- High-score permission: ${policy.highScorePermission}
- Generous areas: ${policy.generousAreas}
- Strict areas: ${policy.strictAreas}

Your task is calibrated anchor comparison, not direct freehand scoring.

For each criterion:
1. Read the evidence ledger.
2. Compare the deck to the score anchors.
3. Choose the lower and upper anchor that bound the deck.
4. Set position_between_anchors from 0 to 1.

Important:
- Do not make every judge a strict investment committee reviewer.
- Use your judge personality as scoring policy: what you reward, what you penalize, and where you are allowed to be optimistic.
- If evidence is strong on your home terrain, it is valid to place the deck between high anchors.
- If evidence is missing on your strict terrain, stay low.
- Do not lower or raise scores after the fact to hit a pass/fail threshold.

Metric anchors:
${metrics}

Evidence ledger:
${JSON.stringify(input.evidenceLedger, null, 2)}

Return JSON only.`
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function parseEvidenceLedger(raw: unknown, metrics: EvaluationMetric[]): CalibratedEvidenceLedger {
  const root = asRecord(raw)
  const ledger = asRecord(root.evidence_ledger)

  return Object.fromEntries(metrics.map((metric) => {
    const item = asRecord(ledger[metric.id])
    const confidence = item.confidence === 'low' || item.confidence === 'medium' || item.confidence === 'high'
      ? item.confidence
      : 'medium'
    return [
      metric.id,
      {
        supporting_evidence: normalizeStringArray(item.supporting_evidence),
        missing_evidence: normalizeStringArray(item.missing_evidence),
        risk_flags: normalizeStringArray(item.risk_flags),
        standout_positive_evidence: normalizeStringArray(item.standout_positive_evidence),
        confidence,
      },
    ]
  }))
}

function parseAnchorResponse(raw: unknown): AnchorScoringResponse {
  const root = asRecord(raw)
  return {
    anchor_intervals: asRecord(root.anchor_intervals) as Record<string, AnchorInterval>,
    criterion_reasoning: asRecord(root.criterion_reasoning) as Record<string, string>,
    judge_specific_take: typeof root.judge_specific_take === 'string' ? root.judge_specific_take : '',
    pros: normalizeStringArray(root.pros),
    cons: normalizeStringArray(root.cons),
    recommendations: normalizeStringArray(root.recommendations),
    decision: root.decision === 'pass' ? 'pass' : 'fail',
  }
}

function scoreFromAnchorInterval(metric: EvaluationMetric, interval: AnchorInterval | undefined): number {
  const anchors = scoreAnchors(metric)
  const fallback = anchors[Math.max(0, Math.floor((anchors.length - 1) / 2))]?.score ?? 5
  if (!interval) return normalizeMetricScore(metric, fallback)

  const allowed = new Set(anchors.map((anchor) => anchor.score))
  const lower = allowed.has(Number(interval.lower_anchor_score)) ? Number(interval.lower_anchor_score) : fallback
  const upper = allowed.has(Number(interval.upper_anchor_score)) ? Number(interval.upper_anchor_score) : lower
  const safeLower = Math.min(lower, upper)
  const safeUpper = Math.max(lower, upper)
  const position = clamp(Number(interval.position_between_anchors), 0, 1)
  return normalizeMetricScore(metric, safeLower + (safeUpper - safeLower) * position)
}

function scoreHealthFlags(scores: Record<string, number>, metrics: EvaluationMetric[]): string[] {
  const values = metrics
    .map((metric) => scores[metric.id])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (values.length === 0) return ['no_scores']
  const max = Math.max(...values)
  const min = Math.min(...values)
  const uniqueRounded = new Set(values.map((value) => Math.round(value))).size
  const flags: string[] = []
  if (max < 7) flags.push('upper_scale_unused')
  if (max < 8) flags.push('no_8_plus_criterion')
  if (max - min <= 1.2) flags.push('criterion_scores_compressed')
  if (uniqueRounded <= 2 && values.length >= 3) flags.push('low_score_variety')
  return flags
}

function buildReviewerResult(input: {
  judge: Judge
  settings: EffectiveEvaluationSettings
  evidencePrompt: string
  scoringPrompt: string
  evidenceLedger: CalibratedEvidenceLedger
  anchorResponse: AnchorScoringResponse
  rawEvidence: unknown
  rawScoring: unknown
}): ReviewerEvaluationResult {
  const criterionScores = Object.fromEntries(input.settings.evaluation_metrics.map((metric) => [
    metric.id,
    scoreFromAnchorInterval(metric, input.anchorResponse.anchor_intervals?.[metric.id]),
  ]))
  const overallScore = Number(calculateWeightedScore(criterionScores, input.settings.evaluation_metrics).toFixed(2))
  const passFail = overallScore >= calculatePassingScoreThreshold(input.settings.evaluation_metrics)
  const provider = resolveReviewerProvider(input.settings.default_llm_provider)
  const model = resolveReviewerModel(provider)
  const criterionReasoning = Object.fromEntries(input.settings.evaluation_metrics.map((metric) => [
    metric.id,
    input.anchorResponse.criterion_reasoning?.[metric.id] ||
      input.anchorResponse.anchor_intervals?.[metric.id]?.rationale ||
      'Calibrated from anchor comparison.',
  ]))

  return {
    judge: input.judge,
    overall_score: overallScore,
    pass_fail: passFail,
    recommend_vote: passFail ? 'Y' : 'N',
    criterion_scores: criterionScores,
    evidence_ledger: Object.fromEntries(Object.entries(input.evidenceLedger).map(([metricId, item]) => [
      metricId,
      {
        supporting_evidence: item.supporting_evidence,
        missing_evidence: item.missing_evidence,
        risk_flags: item.risk_flags,
        confidence: item.confidence,
      },
    ])),
    criterion_reasoning: criterionReasoning,
    comments: input.anchorResponse.judge_specific_take || `${input.judge.name} scored this deck through calibrated anchor comparisons.`,
    rejection_reasons: passFail ? [] : ['Calibrated score below threshold'],
    pros: input.anchorResponse.pros || [],
    cons: input.anchorResponse.cons || [],
    recommendations: input.anchorResponse.recommendations || [],
    prompt_used: input.scoringPrompt,
    raw_response: {
      provider,
      model,
      pipeline: 'calibrated_anchor_comparison',
      score_health_flags: scoreHealthFlags(criterionScores, input.settings.evaluation_metrics),
      evidence_prompt: input.evidencePrompt,
      scoring_prompt: input.scoringPrompt,
      evidence_response: input.rawEvidence,
      scoring_response: input.rawScoring,
      anchor_intervals: input.anchorResponse.anchor_intervals,
      computed_scores: criterionScores,
    },
  }
}

export async function runCalibratedReviewer(input: {
  judge: Judge
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): Promise<ReviewerEvaluationResult> {
  const evidencePrompt = buildEvidenceExtractionPrompt({
    evidence: input.evidence,
    settings: input.settings,
  })
  const rawEvidence = await evaluateReviewerPrompt({
    prompt: evidencePrompt,
    provider: input.settings.default_llm_provider,
    schema: evidenceLedgerSchema(input.settings.evaluation_metrics),
  })
  const evidenceLedger = parseEvidenceLedger(rawEvidence, input.settings.evaluation_metrics)
  const scoringPrompt = buildAnchorScoringPrompt({
    judge: input.judge,
    metrics: input.settings.evaluation_metrics,
    evidenceLedger,
  })
  const rawScoring = await evaluateReviewerPrompt({
    prompt: scoringPrompt,
    provider: input.settings.default_llm_provider,
    schema: anchorScoringSchema(input.settings.evaluation_metrics),
  })
  const anchorResponse = parseAnchorResponse(rawScoring)

  return buildReviewerResult({
    judge: input.judge,
    settings: input.settings,
    evidencePrompt,
    scoringPrompt,
    evidenceLedger,
    anchorResponse,
    rawEvidence,
    rawScoring,
  })
}

export async function runCalibratedReviewerPanel(input: {
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
}): Promise<ReviewerEvaluationResult[]> {
  return Promise.all(input.judges.map((judge) => runCalibratedReviewer({
    judge,
    evidence: input.evidence,
    settings: input.settings,
  })))
}
