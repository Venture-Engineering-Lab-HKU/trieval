import type { EvaluationMetric, Judge } from '@/lib/types'
import { getVenturePitchReviewMetrics } from '@/lib/profiles/default-venture-profile'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import type { GeminiDirectRubric } from './gemini-direct-pdf-lab'
import type { EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult } from './types'

export const JUDGE_OWNED_REPORT_VERSION = 'judge-owned-pitch-report-v7'
export { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
export const MINIMUM_PITCH_DECK_JUDGE_COUNT = 3

export function isDefaultPitchDeckJudgePanel(judgeIds: string[]): boolean {
  const ids = new Set(judgeIds)
  return ids.size === DEFAULT_PITCH_DECK_JUDGE_IDS.length &&
    DEFAULT_PITCH_DECK_JUDGE_IDS.every((judgeId) => ids.has(judgeId))
}

export function isDefaultPitchDeckJudgeSelection(judgeIds: string[]): boolean {
  const ids = new Set(judgeIds)
  const defaultIds = new Set<string>(DEFAULT_PITCH_DECK_JUDGE_IDS)
  return ids.size === judgeIds.length &&
    ids.size >= MINIMUM_PITCH_DECK_JUDGE_COUNT &&
    ids.size <= DEFAULT_PITCH_DECK_JUDGE_IDS.length &&
    judgeIds.every((judgeId) => defaultIds.has(judgeId))
}

function rubricTemplateShape(metrics: EvaluationMetric[]) {
  return metrics.map((metric) => ({
    id: metric.id,
    name: metric.name,
    description: metric.description,
    weight: Number(metric.weight),
    order: Number(metric.order),
    criteria: (metric.subcriteria || []).map((criterion) => ({
      id: criterion.id,
      name: criterion.name,
      description: criterion.description,
      weight: Number(criterion.weight),
    })),
  }))
}

export function isDefaultPitchDeckRubric(metrics: EvaluationMetric[]): boolean {
  return JSON.stringify(rubricTemplateShape(metrics)) ===
    JSON.stringify(rubricTemplateShape(getVenturePitchReviewMetrics()))
}

export const DEFAULT_PITCH_DECK_TEMPLATE = {
  id: 'pitch-deck',
  version: 'pitch-deck-template-v1',
  name: 'Pitch Deck',
  judgeIds: [...DEFAULT_PITCH_DECK_JUDGE_IDS],
  evidencePasses: 3,
  aggregation: 'none' as const,
  scoreDisplay: {
    mode: 'decimal_10' as const,
    minimum: 1,
    maximum: 10,
    decimals: 1,
  },
}

export type SharedCriterionAssessment = {
  criterion_id: string
  status: 'assessable' | 'source_incomplete' | 'not_applicable'
  level: number | null
  evidence_ids: string[]
  observation: string
  reason: string
}

export type SharedCategoryAssessment = {
  category_id: string
  criteria: SharedCriterionAssessment[]
  evidence_passes: number
  canonicalization: 'exact_anchor_majority_or_ordinal_median'
}

export type SharedEvidenceLedger = {
  contract_version: string
  categories: SharedCategoryAssessment[]
}

type PriorityPair = { decisive: string; secondary: string }
type FixedPriorities = Record<string, Record<string, PriorityPair>>

// Frozen before source evidence is read. This is the accepted research mapping
// from each default judge's responsibility, rewards, penalties and uncertainty
// policy to two rubric criteria. It changes importance, never the shared facts.
export const FIXED_PROFILE_PRIORITIES: FixedPriorities = {
  J101: {
    investor_readiness: { decisive: 'market_scale', secondary: 'moat_competition' },
    evidence_traction: { decisive: 'customer_validation', secondary: 'experiment_proof' },
    narrative_emotion: { decisive: 'pain_urgency', secondary: 'clarity' },
    risk_execution: { decisive: 'defensibility', secondary: 'milestones' },
    visual_deck_quality: { decisive: 'demo_quality', secondary: 'visual_evidence' },
  },
  J102: {
    investor_readiness: { decisive: 'business_model', secondary: 'fundraising_ask' },
    evidence_traction: { decisive: 'commercial_proof', secondary: 'quant_metrics' },
    narrative_emotion: { decisive: 'confidence', secondary: 'clarity' },
    risk_execution: { decisive: 'risk_mitigation', secondary: 'feasibility' },
    visual_deck_quality: { decisive: 'visual_evidence', secondary: 'information_hierarchy' },
  },
  J103: {
    investor_readiness: { decisive: 'moat_competition', secondary: 'team_execution' },
    evidence_traction: { decisive: 'experiment_proof', secondary: 'customer_validation' },
    narrative_emotion: { decisive: 'clarity', secondary: 'confidence' },
    risk_execution: { decisive: 'feasibility', secondary: 'defensibility' },
    visual_deck_quality: { decisive: 'demo_quality', secondary: 'visual_evidence' },
  },
  J104: {
    investor_readiness: { decisive: 'traction_validation', secondary: 'team_execution' },
    evidence_traction: { decisive: 'customer_validation', secondary: 'experiment_proof' },
    narrative_emotion: { decisive: 'story_flow', secondary: 'customer_empathy' },
    risk_execution: { decisive: 'feasibility', secondary: 'milestones' },
    visual_deck_quality: { decisive: 'information_hierarchy', secondary: 'demo_quality' },
  },
  J105: {
    investor_readiness: { decisive: 'market_scale', secondary: 'traction_validation' },
    evidence_traction: { decisive: 'commercial_proof', secondary: 'repeatability' },
    narrative_emotion: { decisive: 'pain_urgency', secondary: 'confidence' },
    risk_execution: { decisive: 'gtm', secondary: 'milestones' },
    visual_deck_quality: { decisive: 'information_hierarchy', secondary: 'visual_evidence' },
  },
  J106: {
    investor_readiness: { decisive: 'traction_validation', secondary: 'business_model' },
    evidence_traction: { decisive: 'repeatability', secondary: 'customer_validation' },
    narrative_emotion: { decisive: 'customer_empathy', secondary: 'pain_urgency' },
    risk_execution: { decisive: 'gtm', secondary: 'milestones' },
    visual_deck_quality: { decisive: 'demo_quality', secondary: 'visual_evidence' },
  },
  J107: {
    investor_readiness: { decisive: 'business_model', secondary: 'traction_validation' },
    evidence_traction: { decisive: 'commercial_proof', secondary: 'customer_validation' },
    narrative_emotion: { decisive: 'pain_urgency', secondary: 'confidence' },
    risk_execution: { decisive: 'gtm', secondary: 'risk_mitigation' },
    visual_deck_quality: { decisive: 'visual_evidence', secondary: 'information_hierarchy' },
  },
  J108: {
    investor_readiness: { decisive: 'market_scale', secondary: 'team_execution' },
    evidence_traction: { decisive: 'customer_validation', secondary: 'quant_metrics' },
    narrative_emotion: { decisive: 'customer_empathy', secondary: 'pain_urgency' },
    risk_execution: { decisive: 'risk_mitigation', secondary: 'feasibility' },
    visual_deck_quality: { decisive: 'brand_trust', secondary: 'visual_evidence' },
  },
  J109: {
    investor_readiness: { decisive: 'team_execution', secondary: 'fundraising_ask' },
    evidence_traction: { decisive: 'experiment_proof', secondary: 'repeatability' },
    narrative_emotion: { decisive: 'confidence', secondary: 'story_flow' },
    risk_execution: { decisive: 'milestones', secondary: 'risk_mitigation' },
    visual_deck_quality: { decisive: 'information_hierarchy', secondary: 'brand_trust' },
  },
  J110: {
    investor_readiness: { decisive: 'traction_validation', secondary: 'business_model' },
    evidence_traction: { decisive: 'quant_metrics', secondary: 'experiment_proof' },
    narrative_emotion: { decisive: 'clarity', secondary: 'confidence' },
    risk_execution: { decisive: 'milestones', secondary: 'risk_mitigation' },
    visual_deck_quality: { decisive: 'visual_evidence', secondary: 'information_hierarchy' },
  },
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}

function oneDecimal(value: number) {
  return Math.round((value + Number.EPSILON) * 10) / 10
}

// Anchor levels describe how much support the material shows, and level 4
// needs traceable external support a deck alone rarely has. v7 places level 2
// (what a competent deck shows) at 7 and level 3 (a strong deck) at 9, so a
// good pitch can clear the 7 "back it" line. The v6 map (2 + level × 2) put
// competent decks at 6, and no judge backed even well-known funded decks.
const LEVEL_POSITIONS = [2, 4.5, 7, 9, 10] as const

function criterionPosition(level: number | null): number | null {
  return typeof level === 'number' ? LEVEL_POSITIONS[clamp(Math.round(level), 0, 4)] : null
}

function criterionMap(category: SharedCategoryAssessment) {
  return new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion]))
}

function sharedCategoryPosition(category: SharedCategoryAssessment, rubric: GeminiDirectRubric): number | null {
  const byId = criterionMap(category)
  let total = 0
  let weight = 0
  for (const criterion of rubric.criteria) {
    const position = criterionPosition(byId.get(criterion.id)?.level ?? null)
    if (position === null) return null
    total += position * criterion.weight
    weight += criterion.weight
  }
  return weight > 0 ? total / weight : null
}

const LEVEL_DESCRIPTIONS = ['not shown', 'only asserted', 'adequately shown', 'strongly shown', 'traceably proven'] as const

function levelDescription(level: number | null | undefined) {
  return typeof level === 'number' ? LEVEL_DESCRIPTIONS[clamp(Math.round(level), 0, 4)] : 'unavailable'
}

function stanceDescription(judgeSeverity: number) {
  if (judgeSeverity >= 0.5) return `a risk-tolerant stance adds ${judgeSeverity.toFixed(1)}`
  if (judgeSeverity <= -0.5) return `a strict stance takes off ${Math.abs(judgeSeverity).toFixed(1)}`
  return 'a balanced stance leaves it near the evidence'
}

function severity(judge: Judge) {
  const strictness = clamp(Number(judge.traits?.strictness ?? 3), 1, 5)
  const riskTolerance = clamp(Number(judge.traits?.risk_tolerance ?? 3), 1, 5)
  return (3 - strictness) * 0.4075 + (riskTolerance - 3) * 0.37775
}

function attainment(decisive: number, secondary: number) {
  if (decisive === 0 || (decisive <= 1 && secondary <= 1)) return 'failed' as const
  if (decisive <= 2 || secondary <= 1) return 'partial' as const
  if (decisive === 4 && secondary === 4) return 'exceeded' as const
  return 'satisfied' as const
}

// Symmetric and small. Adequate evidence on a priority is not penalised: the
// 0.5/0.25 priority weighting already moves the score, and a large step here
// made a single one-level evidence flip swing a category by two points.
const ATTAINMENT_ADJUSTMENT = { failed: -1, partial: 0, satisfied: 0, exceeded: 0.5 } as const

function prioritiesFor(judge: Judge, rubric: GeminiDirectRubric): PriorityPair {
  const fixed = FIXED_PROFILE_PRIORITIES[judge.judge_id]?.[rubric.id]
  if (fixed) return fixed
  const [decisive, secondary] = rubric.criteria
  if (!decisive || !secondary) throw new Error(`Rubric ${rubric.id} requires at least two criteria`)
  return { decisive: decisive.id, secondary: secondary.id }
}

function scoreCategory(judge: Judge, category: SharedCategoryAssessment, rubric: GeminiDirectRubric) {
  const byId = criterionMap(category)
  const priorities = prioritiesFor(judge, rubric)
  const decisiveLevel = byId.get(priorities.decisive)?.level
  const secondaryLevel = byId.get(priorities.secondary)?.level
  const sharedPosition = sharedCategoryPosition(category, rubric)
  if (typeof decisiveLevel !== 'number' || typeof secondaryLevel !== 'number' || sharedPosition === null) {
    return { score: null, priorities, components: null }
  }

  const priorityState = attainment(decisiveLevel, secondaryLevel)
  const profilePosition = (
    0.5 * (criterionPosition(decisiveLevel) as number) +
    0.25 * (criterionPosition(secondaryLevel) as number) +
    0.25 * sharedPosition
  )
  const judgeSeverity = severity(judge)
  const raw = profilePosition + judgeSeverity + ATTAINMENT_ADJUSTMENT[priorityState]
  const score = oneDecimal(clamp(raw, 1, 10))

  return {
    score,
    priorities,
    components: {
      shared_evidence_position: oneDecimal(sharedPosition),
      profile_weighted_evidence_position: oneDecimal(profilePosition),
      rater_severity: oneDecimal(judgeSeverity),
      priority_attainment: priorityState,
      priority_attainment_adjustment: ATTAINMENT_ADJUSTMENT[priorityState],
      evidence_ceiling: 10,
      pre_round_total: Number(raw.toFixed(4)),
    },
  }
}

function recommendation(score: number | null) {
  if (score === null) return null
  if (score >= 7) return 'yes'
  if (score >= 5) return 'borderline'
  return 'no'
}

function firstItems(items: string[], limit = 3) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, limit)
}

export function buildJudgeOwnedReviewerEvaluations(input: {
  judges: Judge[]
  rubrics: GeminiDirectRubric[]
  ledger: SharedEvidenceLedger
  evaluationDepth: EvaluationDepth
}): ReviewerEvaluationResult[] {
  const categoryById = new Map(input.ledger.categories.map((category) => [category.category_id, category]))

  return input.judges.map((judge) => {
    const rubricEvaluations = input.rubrics.map((rubric) => {
      const category = categoryById.get(rubric.id)
      if (!category) throw new Error(`Shared evidence is missing category ${rubric.id}`)
      const scored = scoreCategory(judge, category, rubric)
      const byId = criterionMap(category)
      const decisive = byId.get(scored.priorities.decisive)
      const secondary = byId.get(scored.priorities.secondary)
      const strengths = firstItems(category.criteria.filter((item) => (item.level ?? -1) >= 3).map((item) => item.observation))
      const concerns = firstItems(category.criteria.filter((item) => (item.level ?? 5) <= 1).map((item) => item.reason))
      const actions = firstItems(category.criteria
        .filter((item) => (item.level ?? 5) <= 2)
        .map((item) => `Provide stronger evidence for ${rubric.criteria.find((criterion) => criterion.id === item.criterion_id)?.name || item.criterion_id}: ${item.reason}`))
      const perspective = judge.role_label || judge.title || judge.expertise || 'Reviewer'
      const criterionName = (id: string) => (rubric.criteria.find((criterion) => criterion.id === id)?.name || id.replace(/_/g, ' ')).toLowerCase()
      const scoreTake = scored.score === null
        ? `${judge.name} could not score this category because the shared source evidence was incomplete.`
        : `${judge.name} gives ${scored.score.toFixed(1)}/10. As ${perspective}, ${judge.name} weighs ${criterionName(scored.priorities.decisive)} most (${levelDescription(decisive?.level)}) and ${criterionName(scored.priorities.secondary)} next (${levelDescription(secondary?.level)}); ${stanceDescription(severity(judge))}.`

      return {
        rubric_id: rubric.id,
        rubric_name: rubric.name,
        run_mode: input.evaluationDepth,
        overall_score: scored.score,
        recommendation: recommendation(scored.score),
        strengths,
        concerns,
        recommendations: actions,
        judge_specific_take: scoreTake,
        visual_grounding: rubric.id === 'visual_deck_quality'
          ? firstItems(category.criteria.map((item) => item.observation), 2).join(' ')
          : null,
        criterion_scores: Object.fromEntries(category.criteria.map((item) => [
          item.criterion_id,
          criterionPosition(item.level),
        ])),
        criterion_reasoning: Object.fromEntries(category.criteria.map((item) => [item.criterion_id, item.reason])),
        slide_references: firstItems(category.criteria.flatMap((item) => item.evidence_ids), 8)
          .map((evidenceId) => ({ slide_number: evidenceId, reason: 'Shared canonical evidence' })),
        repaired_json: false,
        error: scored.score === null ? 'Shared source evidence was incomplete or not assessable.' : null,
        raw_response: {
          pipeline: 'judge_owned_shared_evidence',
          report_contract_version: JUDGE_OWNED_REPORT_VERSION,
          aggregation: 'none',
          category_id: rubric.id,
          fixed_priorities: scored.priorities,
          score_components: scored.components,
          decisive_evidence: decisive || null,
          secondary_evidence: secondary || null,
          canonical_evidence: category,
        },
      }
    })

    const validScores = rubricEvaluations
      .map((item) => item.overall_score)
      .filter((score): score is number => typeof score === 'number')
    // Existing legacy columns require a judge-level numeric value. This value
    // is compatibility metadata only and is never rendered by the judge-owned report.
    const compatibilityScore = validScores.length
      ? oneDecimal(validScores.reduce((sum, score) => sum + score, 0) / validScores.length)
      : 0
    const positiveCategories = validScores.filter((score) => score >= 7).length

    return {
      judge,
      overall_score: compatibilityScore,
      pass_fail: positiveCategories > validScores.length / 2,
      recommend_vote: positiveCategories > validScores.length / 2 ? 'Y' : 'N',
      criterion_scores: Object.fromEntries(rubricEvaluations.flatMap((item) =>
        typeof item.overall_score === 'number' ? [[item.rubric_id, item.overall_score]] : [])),
      criterion_reasoning: Object.fromEntries(rubricEvaluations.map((item) => [item.rubric_id, item.judge_specific_take || ''])),
      comments: 'This report contains category-specific judge opinions. No judge-level or panel-level overall score is published.',
      rejection_reasons: [],
      pros: firstItems(rubricEvaluations.flatMap((item) => item.strengths)),
      cons: firstItems(rubricEvaluations.flatMap((item) => item.concerns)),
      recommendations: firstItems(rubricEvaluations.flatMap((item) => item.recommendations)),
      prompt_used: 'judge-owned-shared-evidence-v7',
      raw_response: {
        pipeline: 'judge_owned_shared_evidence',
        report_contract_version: JUDGE_OWNED_REPORT_VERSION,
        template: DEFAULT_PITCH_DECK_TEMPLATE,
        aggregation: 'none',
        compatibility_score_not_for_display: compatibilityScore,
      },
      rubric_evaluations: rubricEvaluations,
    }
  })
}

export function buildJudgeOwnedCompatibilitySummary(
  reviewerEvaluations: ReviewerEvaluationResult[]
): EvaluationReportSummary {
  const compatibilityScores = reviewerEvaluations.map((evaluation) => evaluation.overall_score)
  const reviewerCount = reviewerEvaluations.length
  const passCount = reviewerEvaluations.filter((evaluation) => evaluation.pass_fail).length
  return {
    average_score: compatibilityScores.length
      ? oneDecimal(compatibilityScores.reduce((sum, score) => sum + score, 0) / compatibilityScores.length)
      : 0,
    pass_count: passCount,
    reviewer_count: reviewerCount,
    pass_rate: reviewerCount ? Math.round((passCount / reviewerCount) * 100) : 0,
    decision: 'partial',
    criteria_averages: {},
    strengths: [],
    concerns: [],
    recommendations: [],
  }
}

