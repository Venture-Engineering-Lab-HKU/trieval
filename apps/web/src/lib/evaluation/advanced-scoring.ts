/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Judge, DetailedEvaluationResult } from '../types'

interface ScoringContext {
  judge: Judge
  deckText: string
  llmResponse: any
  evaluationOrder: number // Position in judge's evaluation queue
}

interface DeckAnalysis {
  designQuality: number // 0-1 scale
  jargonCount: number // Count of technical jargon
  domainMatch: number // -1 to 1 scale (perfect mismatch to perfect match)
  noveltyVsUsefulness: number // -1 to 1 scale
}

/**
 * Implements the sophisticated scoring algorithm from the original plan:
 *
 * score = base_llm_score +
 *         judge.strictness_sd * strictness_factor +
 *         design_quality * judge.design_sensitivity_persd -
 *         jargon_count * judge.jargon_penalty_persd +
 *         domain_match * judge.expertise_match_bonus_sd -
 *         domain_mismatch * judge.expertise_mismatch_penalty_sd +
 *         novelty_vs_usefulness * judge.novelty_usefulness_bias_sd +
 *         fatigue_effect(evaluation_order) * judge.fatigue_rate_per50decks +
 *         random_noise * judge.variability_sd_multiplier
 */
export function calculateAdvancedScore(
  baseLLMScore: number,
  criterion: string,
  context: ScoringContext
): number {
  const { judge, evaluationOrder } = context
  const deckAnalysis = analyzeDeck(context.deckText, context.judge)

  // Base LLM score (1-7 scale)
  let adjustedScore = baseLLMScore

  // 1. Strictness adjustment
  const strictnessAdjustment = (judge.strictness_sd || 0) * getStrictnessIntensity(criterion)
  adjustedScore += strictnessAdjustment

  // 2. Design sensitivity (affects presentation-related criteria more)
  const designEffect = deckAnalysis.designQuality * (judge.design_sensitivity_persd || 0) * getDesignWeight(criterion)
  adjustedScore += designEffect

  // 3. Jargon penalty (negative effect on clarity)
  const jargonPenalty = deckAnalysis.jargonCount * (judge.jargon_penalty_persd || 0) * getJargonWeight(criterion)
  adjustedScore -= jargonPenalty

  // 4. Expertise match bonus/penalty
  const expertiseEffect = calculateExpertiseEffect(deckAnalysis.domainMatch, judge, criterion)
  adjustedScore += expertiseEffect

  // 5. Novelty vs Usefulness bias
  const noveltyEffect = deckAnalysis.noveltyVsUsefulness * (judge.novelty_usefulness_bias_sd || 0) * getNoveltyWeight(criterion)
  adjustedScore += noveltyEffect

  // 6. Fatigue effect (gets worse with more evaluations)
  const fatigueEffect = calculateFatigueEffect(evaluationOrder, judge.fatigue_rate_per50decks || 0)
  adjustedScore += fatigueEffect

  // 7. Random variability (judge consistency)
  const randomNoise = (Math.random() - 0.5) * 2 * (judge.variability_sd_multiplier || 1)
  adjustedScore += randomNoise

  // Clamp to valid range [1, 7]
  return Math.max(1, Math.min(7, adjustedScore))
}

function analyzeDeck(deckText: string, judge: Judge): DeckAnalysis {
  // Simplified deck analysis - in production this would be more sophisticated
  const words = deckText.toLowerCase().split(/\s+/)

  // Design quality heuristic (based on text structure, formatting indicators)
  const hasGoodStructure = deckText.includes('•') || deckText.includes('-') || deckText.includes('1.')
  const hasMetrics = /\d+%|\$\d+|[0-9]+x/.test(deckText)
  const designQuality = (hasGoodStructure ? 0.3 : 0) + (hasMetrics ? 0.4 : 0) + Math.random() * 0.3

  // Jargon count (technical terms that might confuse)
  const jargonTerms = ['blockchain', 'AI', 'ML', 'API', 'SaaS', 'B2B', 'MVP', 'KPI', 'ROI', 'EBITDA']
  const jargonCount = jargonTerms.filter(term =>
    words.some(word => word.includes(term.toLowerCase()))
  ).length

  // Domain match (how well deck aligns with judge expertise)
  const judgeExpertise = judge.expertise?.toLowerCase() || ''
  const deckDomains = extractDomains(deckText)
  const domainMatch = calculateDomainAlignment(deckDomains, judgeExpertise)

  // Novelty vs Usefulness (based on language patterns)
  const noveltyIndicators = ['revolutionary', 'innovative', 'breakthrough', 'disruptive', 'cutting-edge']
  const usefulnessIndicators = ['solve', 'problem', 'pain point', 'efficiency', 'cost-effective']

  const noveltyScore = noveltyIndicators.filter(term =>
    deckText.toLowerCase().includes(term)
  ).length / noveltyIndicators.length

  const usefulnessScore = usefulnessIndicators.filter(term =>
    deckText.toLowerCase().includes(term)
  ).length / usefulnessIndicators.length

  const noveltyVsUsefulness = noveltyScore - usefulnessScore // -1 to 1 scale

  return {
    designQuality,
    jargonCount,
    domainMatch,
    noveltyVsUsefulness
  }
}

function extractDomains(text: string): string[] {
  const domains = []
  const lowerText = text.toLowerCase()

  if (lowerText.includes('fintech') || lowerText.includes('financial')) domains.push('fintech')
  if (lowerText.includes('health') || lowerText.includes('medical')) domains.push('healthcare')
  if (lowerText.includes('ai') || lowerText.includes('artificial intelligence')) domains.push('ai')
  if (lowerText.includes('ecommerce') || lowerText.includes('e-commerce')) domains.push('ecommerce')
  if (lowerText.includes('saas') || lowerText.includes('software')) domains.push('saas')
  if (lowerText.includes('gaming') || lowerText.includes('game')) domains.push('gaming')
  if (lowerText.includes('crypto') || lowerText.includes('blockchain')) domains.push('crypto')

  return domains
}

function calculateDomainAlignment(deckDomains: string[], judgeExpertise: string): number {
  if (deckDomains.length === 0) return 0

  const matches = deckDomains.filter(domain =>
    judgeExpertise.includes(domain.toLowerCase())
  ).length

  return matches > 0 ? (matches / deckDomains.length) * 2 - 1 : -0.3 // -1 to 1 scale
}

function getStrictnessIntensity(criterion: string): number {
  // Different criteria are affected by strictness differently
  const intensityMap: Record<string, number> = {
    'novelty': 0.8,
    'usefulness': 0.6,
    'team': 1.2, // Strictness affects team evaluation most
    'market': 0.9,
    'traction': 1.1,
    'financials': 1.3, // Very strict on financials
    'story_design': 0.7
  }
  return intensityMap[criterion] || 1.0
}

function getDesignWeight(criterion: string): number {
  // Design sensitivity primarily affects presentation criteria
  const weightMap: Record<string, number> = {
    'novelty': 0.3,
    'usefulness': 0.2,
    'team': 0.4,
    'market': 0.3,
    'traction': 0.3,
    'financials': 0.5,
    'story_design': 1.5 // Highest impact on presentation
  }
  return weightMap[criterion] || 0.5
}

function getJargonWeight(criterion: string): number {
  // Jargon affects clarity and communication
  const weightMap: Record<string, number> = {
    'novelty': 0.2,
    'usefulness': 0.4,
    'team': 0.3,
    'market': 0.6,
    'traction': 0.5,
    'financials': 0.7,
    'story_design': 1.0 // Most affected by unclear communication
  }
  return weightMap[criterion] || 0.5
}

function getNoveltyWeight(criterion: string): number {
  // Novelty bias primarily affects innovation-related criteria
  const weightMap: Record<string, number> = {
    'novelty': 1.5, // Highest impact
    'usefulness': -0.8, // Negative correlation
    'team': 0.2,
    'market': 0.4,
    'traction': 0.1,
    'financials': -0.3,
    'story_design': 0.3
  }
  return weightMap[criterion] || 0.0
}

function calculateExpertiseEffect(domainMatch: number, judge: Judge, criterion: string): number {
  const matchBonus = judge.expertise_match_bonus_sd || 0
  const mismatchPenalty = judge.expertise_mismatch_penalty_sd || 0

  if (domainMatch > 0) {
    return domainMatch * matchBonus * getExpertiseWeight(criterion)
  } else {
    return Math.abs(domainMatch) * mismatchPenalty * getExpertiseWeight(criterion)
  }
}

function getExpertiseWeight(criterion: string): number {
  // Expertise match affects technical criteria more
  const weightMap: Record<string, number> = {
    'novelty': 1.2,
    'usefulness': 1.1,
    'team': 0.8,
    'market': 1.3, // High impact on market assessment
    'traction': 1.0,
    'financials': 0.9,
    'story_design': 0.6
  }
  return weightMap[criterion] || 1.0
}

function calculateFatigueEffect(evaluationOrder: number, fatigueRate: number): number {
  // Fatigue accumulates with each evaluation
  // More negative effect as evaluation order increases
  return -(evaluationOrder / 50) * fatigueRate
}

export function generateAdvancedEvaluation(
  judge: Judge,
  deckText: string,
  llmResponse: any,
  evaluationOrder: number = 0
): DetailedEvaluationResult {
  const context: ScoringContext = {
    judge,
    deckText,
    llmResponse,
    evaluationOrder
  }

  // Apply advanced scoring to each criterion
  const scores = {
    score_novelty: calculateAdvancedScore(llmResponse.score_novelty || 4, 'novelty', context),
    score_usefulness: calculateAdvancedScore(llmResponse.score_usefulness || 4, 'usefulness', context),
    score_team: calculateAdvancedScore(llmResponse.score_team || 4, 'team', context),
    score_market: calculateAdvancedScore(llmResponse.score_market || 4, 'market', context),
    score_traction: calculateAdvancedScore(llmResponse.score_traction || 4, 'traction', context),
    score_financials: calculateAdvancedScore(llmResponse.score_financials || 4, 'financials', context),
    score_story_design: calculateAdvancedScore(llmResponse.score_story_design || 4, 'story_design', context)
  }

  // Calculate weighted overall score
  const weights = {
    novelty: 0.15,
    usefulness: 0.15,
    team: 0.20,
    market: 0.15,
    traction: 0.15,
    financials: 0.10,
    story_design: 0.10
  }

  const overallScore =
    scores.score_novelty * weights.novelty +
    scores.score_usefulness * weights.usefulness +
    scores.score_team * weights.team +
    scores.score_market * weights.market +
    scores.score_traction * weights.traction +
    scores.score_financials * weights.financials +
    scores.score_story_design * weights.story_design

  // Calculate evaluation duration based on judge speed
  const baseDuration = judge.speed_mean_min_per_deck || 10
  const speedVariation = (judge.speed_sd_min || 2) * (Math.random() - 0.5) * 2
  const duration = Math.max(3, baseDuration + speedVariation) // Minimum 3 minutes

  return {
    ...scores,
    overall_score: Number(overallScore.toFixed(2)),
    feedback_pros: llmResponse.feedback_pros || 'No specific pros identified.',
    feedback_cons: llmResponse.feedback_cons || 'No specific cons identified.',
    feedback_recommendations: llmResponse.feedback_recommendations || 'No specific recommendations provided.',
    pass_fail: llmResponse.pass_fail || overallScore >= 4,
    duration_sec: Math.round(duration * 60)
  }
}