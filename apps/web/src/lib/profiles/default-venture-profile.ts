import type { EvaluationMetric } from '../types'

export type VenturePitchReviewCriterion = {
  id: string
  name: string
  weight: number
  description: string
}

export type VenturePitchReviewRubric = {
  id: string
  name: string
  purpose: string
  criteria: VenturePitchReviewCriterion[]
}

export const VENTURE_PITCH_REVIEW_RUBRICS: VenturePitchReviewRubric[] = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    purpose: 'Would an investor understand the opportunity, proof, business model, team, and ask?',
    criteria: [
      { id: 'market_scale', name: 'Market scale', weight: 18, description: 'Market size, segment clarity, beachhead, why this can be venture-scale.' },
      { id: 'traction_validation', name: 'Traction / validation', weight: 24, description: 'Revenue, pilots, customers, LOIs, growth, retention, or demand proof.' },
      { id: 'business_model', name: 'Business model', weight: 18, description: 'Pricing, monetization, margins, sales model, and commercial logic.' },
      { id: 'team_execution', name: 'Team execution', weight: 16, description: 'Founder-market fit, team capability, relevant experience, execution credibility.' },
      { id: 'fundraising_ask', name: 'Fundraising ask', weight: 14, description: 'Round, use of funds, milestones, and financing logic.' },
      { id: 'moat_competition', name: 'Moat / competition', weight: 10, description: 'Competitive differentiation, defensibility, IP, data advantage, switching costs.' },
    ],
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Does the deck prove demand with metrics, customers, pilots, revenue, or repeatable validation?',
    criteria: [
      { id: 'quant_metrics', name: 'Quantified metrics', weight: 22, description: 'Specific numbers, financial metrics, usage, conversion, growth, TAM/SAM/SOM.' },
      { id: 'customer_validation', name: 'Customer validation', weight: 24, description: 'Named or specific customer, user, pilot, LOI, waitlist, feedback, or case-study evidence.' },
      { id: 'commercial_proof', name: 'Commercial proof', weight: 20, description: 'Revenue, paid contracts, pricing, margin, sales pipeline, or unit economics.' },
      { id: 'experiment_proof', name: 'Experiment proof', weight: 18, description: 'MVP, prototype, trials, tests, retention, conversion, or validated learning.' },
      { id: 'repeatability', name: 'Repeatability', weight: 16, description: 'Repeatable GTM, channels, partnerships, distribution, and scalable customer acquisition.' },
    ],
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    purpose: 'Does the deck make the problem emotionally legible while still sounding confident and clear?',
    criteria: [
      { id: 'pain_urgency', name: 'Pain and urgency', weight: 22, description: 'Clear problem, pain, urgency, stakes, or cost of inaction.' },
      { id: 'customer_empathy', name: 'Customer empathy', weight: 18, description: 'Specific user/customer understanding and lived problem clarity.' },
      { id: 'story_flow', name: 'Story flow', weight: 20, description: 'Coherent arc from problem to solution, market, proof, team, and ask.' },
      { id: 'confidence', name: 'Investor confidence', weight: 20, description: 'Credible tone, proof-backed confidence, traction narrative, and readiness.' },
      { id: 'clarity', name: 'Clarity', weight: 20, description: 'Plain explanation of what the product is, who it is for, and why it matters.' },
    ],
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    purpose: 'Does the team show how it will execute, reduce risk, and defend the business?',
    criteria: [
      { id: 'gtm', name: 'Go-to-market', weight: 24, description: 'Sales channels, acquisition, launch motion, partnerships, and GTM sequence.' },
      { id: 'milestones', name: 'Milestones', weight: 18, description: 'Roadmap, timeline, use of funds, next milestones, and sequencing.' },
      { id: 'feasibility', name: 'Operational feasibility', weight: 18, description: 'Technical, product, regulatory, supply, or delivery feasibility.' },
      { id: 'risk_mitigation', name: 'Risk mitigation', weight: 22, description: 'Named risks, mitigation plan, compliance, privacy, IP, regulatory or clinical risk.' },
      { id: 'defensibility', name: 'Defensibility', weight: 18, description: 'Moat, proprietary tech/data, differentiation, advantage, and durability.' },
    ],
  },
  {
    id: 'visual_deck_quality',
    name: 'Visual Deck Quality',
    purpose: 'Does the actual deck artifact communicate professionally through design, hierarchy, visual proof, and demo clarity?',
    criteria: [
      { id: 'slide_design', name: 'Slide design', weight: 22, description: 'Typography, spacing, layout quality, visual polish, and professional presentation.' },
      { id: 'information_hierarchy', name: 'Information hierarchy', weight: 22, description: 'Whether the important facts are easy to scan, compare, and understand quickly.' },
      { id: 'demo_quality', name: 'Demo / product proof', weight: 20, description: 'Product screenshots, mockups, workflow visuals, technical diagrams, or live proof quality.' },
      { id: 'visual_evidence', name: 'Visual evidence', weight: 20, description: 'Charts, customer proof, traction visuals, photos, partner logos, or real-world evidence.' },
      { id: 'brand_trust', name: 'Brand trust', weight: 16, description: 'Consistency, credibility, visual trust, and whether the deck feels investor-ready.' },
    ],
  },
]

export const VENTURE_PITCH_REVIEW_METRIC_IDS = VENTURE_PITCH_REVIEW_RUBRICS.map((rubric) => rubric.id)

export const LEGACY_VENTURE_RUBRIC_IDS = [
  'team_competency',
  'business_development_potential',
  'innovativeness',
  'research_and_development',
  'research_development',
]

export function getVenturePitchReviewRubrics(): VenturePitchReviewRubric[] {
  return VENTURE_PITCH_REVIEW_RUBRICS.map((rubric) => ({
    ...rubric,
    criteria: rubric.criteria.map((criterion) => ({ ...criterion })),
  }))
}

export function getVenturePitchReviewMetrics(): EvaluationMetric[] {
  return VENTURE_PITCH_REVIEW_RUBRICS.map((rubric, index) => ({
    id: rubric.id,
    name: rubric.name,
    description: rubric.purpose,
    weight: 20,
    order: index + 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria: rubric.criteria.map((criterion) => ({ ...criterion })),
  }))
}

export function isLegacyVenturePitchReviewMetricSet(metrics: EvaluationMetric[] | null | undefined): boolean {
  if (!metrics?.length) return false

  const ids = new Set(metrics.map((metric) => metric.id))
  const legacyMatches = LEGACY_VENTURE_RUBRIC_IDS.filter((id) => ids.has(id)).length
  const currentMatches = VENTURE_PITCH_REVIEW_METRIC_IDS.filter((id) => ids.has(id)).length

  return legacyMatches >= 2 && currentMatches === 0
}
