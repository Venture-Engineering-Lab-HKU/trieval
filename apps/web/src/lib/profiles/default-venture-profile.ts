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

const STARTUP_EVENT_SCORE_ANCHORS = [
  { score: 1, label: 'Major gap', description: 'The criterion is absent, contradicted, or unsupported by the submitted material.' },
  { score: 2, label: 'Weak', description: 'Some relevant signal exists, but important gaps make the case difficult to trust.' },
  { score: 3, label: 'Credible but incomplete', description: 'The submission makes a plausible case, with meaningful strengths and unresolved gaps.' },
  { score: 4, label: 'Strong', description: 'The criterion is clearly supported by specific, credible evidence appropriate to the startup stage.' },
  { score: 5, label: 'Exceptional for stage', description: 'The submission provides unusually strong, specific evidence for this stage and context.' },
]

export const VENTURE_PITCH_REVIEW_RUBRICS: VenturePitchReviewRubric[] = [
  {
    id: 'team_founder_strength',
    name: 'Team & Founder Strength',
    purpose: 'Does the team show the capabilities, commitment, insight, and founder–problem fit to build this venture?',
    criteria: [
      { id: 'relevant_capabilities', name: 'Relevant capabilities', weight: 20, description: 'Skills and experience relevant to building, selling, and delivering the proposed venture.' },
      { id: 'founder_problem_fit', name: 'Founder–problem fit', weight: 20, description: 'Credible connection between the team and the problem, customer, or domain.' },
      { id: 'demonstrated_execution', name: 'Demonstrated execution', weight: 25, description: 'Evidence the founders have built, shipped, learned, recruited, or delivered meaningful work.' },
      { id: 'commitment', name: 'Commitment', weight: 15, description: 'Clarity of ownership, motivation, availability, and willingness to pursue the work.' },
      { id: 'complementary_skills', name: 'Complementary skills', weight: 20, description: 'Coverage of the technical, customer, commercial, and operational capabilities needed next.' },
    ],
  },
  {
    id: 'problem_customer_insight',
    name: 'Problem & Customer Insight',
    purpose: 'Does the team understand a meaningful problem, the people who experience it, and why it matters now?',
    criteria: [
      { id: 'problem_significance', name: 'Problem significance', weight: 25, description: 'Importance, frequency, severity, or cost of the problem for a defined customer.' },
      { id: 'customer_definition', name: 'Customer definition', weight: 20, description: 'Specificity of the target user, buyer, beneficiary, and use context.' },
      { id: 'customer_understanding', name: 'Customer understanding', weight: 25, description: 'Depth of insight into customer behavior, needs, constraints, and alternatives.' },
      { id: 'problem_validation', name: 'Problem validation', weight: 20, description: 'Interviews, observations, usage, commitments, or other evidence that the problem exists.' },
      { id: 'urgency', name: 'Urgency', weight: 10, description: 'Why the customer would act now rather than tolerate the status quo.' },
    ],
  },
  {
    id: 'solution_differentiation',
    name: 'Solution & Differentiation',
    purpose: 'Is the solution clear, useful, meaningfully differentiated, and plausible for the problem described?',
    criteria: [
      { id: 'solution_clarity', name: 'Solution clarity', weight: 25, description: 'What the product does, for whom, and how it addresses the problem.' },
      { id: 'problem_solution_fit', name: 'Problem–solution fit', weight: 20, description: 'How directly the proposed solution resolves the customer problem and constraints.' },
      { id: 'novelty', name: 'Novelty', weight: 15, description: 'Distinctive insight, approach, technology, or application compared with available alternatives.' },
      { id: 'competitive_differentiation', name: 'Competitive differentiation', weight: 25, description: 'Why customers would choose this solution over incumbents, substitutes, or doing nothing.' },
      { id: 'defensibility', name: 'Defensibility', weight: 15, description: 'Potential for durable advantage through data, distribution, workflow, IP, network effects, or learning.' },
    ],
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Does the submission provide stage-appropriate proof that customers want, use, or will pay for the solution?',
    criteria: [
      { id: 'customer_validation', name: 'Customer validation', weight: 25, description: 'Specific customer conversations, pilots, LOIs, waitlists, commitments, or feedback.' },
      { id: 'product_evidence', name: 'Product evidence', weight: 20, description: 'Prototype, working product, user testing, demonstrations, or measurable product progress.' },
      { id: 'usage_traction', name: 'Usage traction', weight: 20, description: 'Active users, engagement, retention, repeat use, or other behavior showing demand.' },
      { id: 'commercial_proof', name: 'Commercial proof', weight: 20, description: 'Revenue, paid contracts, pipeline, pricing validation, or unit-economic evidence where stage-appropriate.' },
      { id: 'quantified_evidence', name: 'Quantified evidence', weight: 15, description: 'Specific, interpretable metrics with dates, denominators, comparisons, and credible sources.' },
    ],
  },
  {
    id: 'market_business_viability',
    name: 'Market & Business Viability',
    purpose: 'Is there a realistic market and business model that could support a durable, scalable venture?',
    criteria: [
      { id: 'market_opportunity', name: 'Market opportunity', weight: 25, description: 'Defined market, customer segments, market logic, and credible opportunity size.' },
      { id: 'business_model', name: 'Business model', weight: 25, description: 'Who pays, what they pay for, pricing logic, margins, and commercial sustainability.' },
      { id: 'go_to_market', name: 'Go-to-market logic', weight: 25, description: 'Acquisition channels, sales motion, partnerships, distribution, and path to customers.' },
      { id: 'scalability', name: 'Scalability', weight: 15, description: 'How the venture can grow without costs, operations, or complexity growing at the same rate.' },
      { id: 'market_timing', name: 'Market timing', weight: 10, description: 'Why the market, technology, regulation, or customer behavior makes the opportunity timely.' },
    ],
  },
  {
    id: 'execution_next_steps',
    name: 'Execution & Next Steps',
    purpose: 'Does the team have a realistic plan to learn, reduce risk, and reach the next meaningful milestone?',
    criteria: [
      { id: 'near_term_plan', name: 'Near-term plan', weight: 25, description: 'Concrete next milestones, sequencing, ownership, and timing.' },
      { id: 'feasibility', name: 'Feasibility', weight: 20, description: 'Technical, operational, regulatory, supply, or delivery feasibility.' },
      { id: 'risk_identification', name: 'Risk identification', weight: 20, description: 'Awareness of the most important technical, customer, commercial, legal, or execution risks.' },
      { id: 'risk_mitigation', name: 'Risk mitigation', weight: 20, description: 'Specific experiments, safeguards, resources, or decisions to reduce the identified risks.' },
      { id: 'resource_use', name: 'Resource use', weight: 15, description: 'Clear use of funding, mentorship, program support, or team capacity to reach the next milestone.' },
    ],
  },
  {
    id: 'event_program_fit',
    name: 'Event & Program Fit',
    purpose: 'Is this venture appropriate for the event or program, and would participation create meaningful value?',
    criteria: [
      { id: 'theme_fit', name: 'Theme fit', weight: 25, description: 'Alignment with the event or program topic, mission, or community.' },
      { id: 'stage_fit', name: 'Stage fit', weight: 25, description: 'Fit between the startup’s maturity and the program’s intended stage.' },
      { id: 'cohort_value', name: 'Cohort value', weight: 20, description: 'Potential contribution to peer learning, community, or the event experience.' },
      { id: 'program_benefit', name: 'Program benefit', weight: 30, description: 'Likelihood the team would benefit from the event’s resources, exposure, or support.' },
    ],
  },
  {
    id: 'communication_deck_quality',
    name: 'Communication & Deck Quality',
    purpose: 'Does the submission communicate its case clearly and accessibly without allowing polish to substitute for substance?',
    criteria: [
      { id: 'clarity', name: 'Clarity', weight: 30, description: 'The main idea, customer, problem, solution, and evidence are understandable.' },
      { id: 'information_hierarchy', name: 'Information hierarchy', weight: 25, description: 'Important claims and evidence are easy to find, scan, and compare.' },
      { id: 'readability', name: 'Readability', weight: 20, description: 'Typography, labels, contrast, density, and accessibility support comprehension.' },
      { id: 'story_coherence', name: 'Story coherence', weight: 15, description: 'The sequence connects problem, solution, evidence, opportunity, and next steps.' },
      { id: 'presentation_quality', name: 'Presentation quality', weight: 10, description: 'Visual polish and professionalism, considered as a communication aid rather than startup quality.' },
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
  'investor_readiness',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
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
    weight: [15, 15, 15, 20, 15, 10, 5, 5][index],
    order: index + 1,
    min_score: 1,
    max_score: 5,
    score_step: 1,
    score_anchors: STARTUP_EVENT_SCORE_ANCHORS.map((anchor) => ({ ...anchor })),
    evidence_requirements: [
      'Use evidence appropriate to the startup stage; do not penalize an early-stage team for not having growth-stage evidence.',
      'Distinguish missing evidence from evidence that is weak or contradicted.',
    ],
    subcriteria: rubric.criteria.map((criterion) => ({ ...criterion })),
  }))
}

export function isLegacyVenturePitchReviewMetricSet(metrics: EvaluationMetric[] | null | undefined): boolean {
  if (!metrics?.length) return false

  const ids = new Set(metrics.map((metric) => metric.id))
  const legacyMatches = LEGACY_VENTURE_RUBRIC_IDS.filter((id) => ids.has(id)).length
  const currentMatches = VENTURE_PITCH_REVIEW_METRIC_IDS.filter((id) => ids.has(id)).length

  return legacyMatches >= 2 && currentMatches < 3
}
