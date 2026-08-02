import type { EvaluationMetric } from '@/lib/types'

export const COHORT_A5_A8_PROFILE_NAME = 'Cohort 1 — A5/A8 Pitch Evaluation'

export const COHORT_A5_A8_PROFILE_DESCRIPTION =
  'Independent A5 and A8 pitch-deck grading using the course rubric supplied by Dr. Li.'

export const COHORT_A5_A8_PROFILE_PURPOSE =
  'Grade idea novelty, market attractiveness, solution potential, team potential, and investment interest before comparing A5 with A8.'

export const COHORT_A5_A8_SYSTEM_JUDGE_IDS = [
  'J101',
  'J102',
  'J103',
  'J104',
  'J105',
  'J106',
  'J107',
  'J108',
  'J109',
  'J110',
]

export const COHORT_A5_A8_GUIDANCE_PROMPT = `Evaluate the submitted pitch deck independently using only evidence visible in that PDF.

Course context:
- Interpret novelty, market conditions, customer behavior, regulation, and entry barriers in the Thailand context where the deck or rubric makes that relevant.
- Do not use or assume knowledge of another version of the same team's deck.
- Do not compare A5 with A8 while scoring. Version comparison happens only after both independent evaluations are complete.
- Treat claims as claims unless the deck supplies supporting data, customer evidence, a prototype, a demonstration, or another verifiable proof point.
- Missing evidence should reduce only the affected rubric or subcriterion.
- Keep all output in English.
- The investment-interest score is an independent judgment. Do not back-solve other scores to force a desired recommendation.`

const SCORE_ANCHORS = [
  {
    score: 1,
    label: 'Absent',
    description: 'The required evidence is absent, unusable, or contradicted.',
  },
  {
    score: 3,
    label: 'Weak',
    description: 'The deck makes a limited or weakly supported case with major gaps.',
  },
  {
    score: 5,
    label: 'Average',
    description: 'The deck provides mixed early-stage evidence with meaningful strengths and weaknesses.',
  },
  {
    score: 7,
    label: 'Strong',
    description: 'The deck provides a clear, credible, and well-supported case.',
  },
  {
    score: 9,
    label: 'Standout',
    description: 'The evidence is unusually strong and would stand out among comparable teams.',
  },
  {
    score: 10,
    label: 'Exceptional',
    description: 'The criterion is outstanding, complete, and exceptionally well supported.',
  },
]

export const COHORT_A5_A8_EVALUATION_METRICS: EvaluationMetric[] = [
  {
    id: 'idea_novelty',
    name: 'Idea Novelty',
    description:
      'How novel and differentiated the idea is in the Thailand context, including whether similar startups or solutions already address the same need.',
    weight: 20,
    order: 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    evidence_requirements: [
      'A clear explanation of what is new or distinctive',
      'Relevant comparison with existing alternatives or incumbent solutions',
    ],
    score_anchors: SCORE_ANCHORS,
    subcriteria: [
      {
        id: 'novelty_differentiation',
        name: 'Novelty and differentiation',
        weight: 100,
        description:
          'Distinctiveness of the idea, including new social phenomena, emerging industries, new technologies, or a defensible difference from existing solutions.',
      },
    ],
  },
  {
    id: 'market_attractiveness',
    name: 'Market Attractiveness',
    description:
      'Whether the identified market gap, beachhead customers, growth conditions, competitive structure, regulation, and entry barriers support an attractive opportunity.',
    weight: 20,
    order: 2,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    evidence_requirements: [
      'A realistic market gap or unmet need',
      'A specific beachhead or early-adopter segment',
      'Evidence about market size, growth, competition, regulation, or entry barriers',
    ],
    score_anchors: SCORE_ANCHORS,
    subcriteria: [
      {
        id: 'market_gap',
        name: 'Market gap',
        weight: 30,
        description:
          'Whether the identified market gap is realistic and existing solutions are materially insufficient.',
      },
      {
        id: 'beachhead_early_adopters',
        name: 'Beachhead and early adopters',
        weight: 30,
        description:
          'Whether the first customer segment is specific, credible, reachable, and likely to adopt or pay.',
      },
      {
        id: 'market_size_growth_competition',
        name: 'Size, growth, competition, and barriers',
        weight: 40,
        description:
          'Market size and growth, competitive intensity, dominant players, regulation, entry barriers, and the marketing burden required to compete.',
      },
    ],
  },
  {
    id: 'solution_potential',
    name: 'Solution Potential',
    description:
      'Whether the prototype, product fit, launch plan, go-to-market strategy, roadmap, fundraising logic, risk management, and defensibility support a viable solution.',
    weight: 20,
    order: 3,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    evidence_requirements: [
      'A communicated prototype, demonstration, workflow, or feature set',
      'A credible launch and go-to-market plan',
      'Evidence supporting feasibility, uniqueness, or defensibility',
    ],
    score_anchors: SCORE_ANCHORS,
    subcriteria: [
      {
        id: 'prototype_problem_solution_fit',
        name: 'Prototype and problem-solution fit',
        weight: 50,
        description:
          'Quality and completeness of the prototype, clarity of its features, uniqueness, and fit with the identified market gap.',
      },
      {
        id: 'launch_readiness',
        name: 'Launch readiness',
        weight: 40,
        description:
          'Feasibility of the sales and go-to-market strategy, roadmap, fundraising plan, risk management, and supporting evidence.',
      },
      {
        id: 'ip_defensibility',
        name: 'IP and defensibility',
        weight: 10,
        description:
          'Patents, proprietary technology, data, know-how, switching costs, or other credible protection against imitation.',
      },
    ],
  },
  {
    id: 'team_potential',
    name: 'Team Potential',
    description:
      'Whether the team has the network, resources, knowledge, experience, execution discipline, and cohesion required to pursue the opportunity.',
    weight: 20,
    order: 4,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    evidence_requirements: [
      'Relevant team roles, experience, resources, or customer access',
      'Evidence of execution capability or disciplined progress',
    ],
    score_anchors: SCORE_ANCHORS,
    subcriteria: [
      {
        id: 'network_customer_access',
        name: 'Network and customer access',
        weight: 25,
        description:
          'Ability to reach beachhead users, buyers, partners, experts, or other important stakeholders.',
      },
      {
        id: 'capital_resources',
        name: 'Capital and resources',
        weight: 15,
        description:
          'Access to capital, talent, tools, partnerships, or other resources needed to execute.',
      },
      {
        id: 'knowledge_experience',
        name: 'Knowledge and experience',
        weight: 25,
        description:
          'Relevant domain knowledge, founder-market fit, technical ability, commercial experience, and complementary capabilities.',
      },
      {
        id: 'execution_capability',
        name: 'Execution capability',
        weight: 25,
        description:
          'Evidence that the team acts quickly, completes work to a high standard, learns, and executes with discipline.',
      },
      {
        id: 'team_cohesion',
        name: 'Team cohesion',
        weight: 10,
        description:
          'Ability to resolve disagreement professionally, maintain trust, and operate effectively as a team.',
      },
    ],
  },
  {
    id: 'overall_investment_interest',
    name: 'Overall Investment Interest',
    description:
      'Whether this judge would move the team to the next fundraising phase, begin diligence, invest, or introduce the team to other investors.',
    weight: 20,
    order: 5,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    evidence_requirements: [
      'A holistic but evidence-grounded judgment based on the submitted deck',
    ],
    score_anchors: SCORE_ANCHORS,
    subcriteria: [
      {
        id: 'next_step_interest',
        name: 'Next-step investment interest',
        weight: 100,
        description:
          'The strength of the judge’s willingness to proceed to diligence, invest, or make an investor introduction.',
      },
    ],
  },
]

export const COHORT_A5_A8_PROMPT_TEMPLATE = `You are {{judge_name}}, serving as {{judge_title}} for this evaluation.

Assigned judge context:
- Panel role: {{judge_role}}
- Organization/background: {{judge_firm}}
- Experience: {{judge_years}} years
- Expertise: {{judge_expertise}}
- Review style: {{judge_personality}}
- Evaluation priorities: {{judge_investment_strategy}}

Judge-specific instruction:
{{judge_prompt}}

Apply the assigned judge's lens while using the shared course rubric consistently.

Profile-wide guidance:
{{guidance_prompt}}

Rubric contract:
{{criteria_list}}

Submission evidence:
{{deck_content}}

Return exactly one structured evaluation in this shape:
{{example_scores_json}}

Rules:
- Evaluate the submitted artifact itself and use only visible or extracted evidence.
- Score each rubric and subcriterion independently.
- Do not invent missing facts or infer evidence from the file name.
- Keep all output in English.
- Return JSON only, without markdown or prose outside the required structure.`

export const COHORT_A5_A8_PROFILE_PAYLOAD = {
  name: COHORT_A5_A8_PROFILE_NAME,
  description: COHORT_A5_A8_PROFILE_DESCRIPTION,
  purpose: COHORT_A5_A8_PROFILE_PURPOSE,
  judge_selection: 'random',
  default_system_judge_ids: COHORT_A5_A8_SYSTEM_JUDGE_IDS,
  default_custom_judge_ids: [],
  is_default: false,
  rubric: {
    name: `${COHORT_A5_A8_PROFILE_NAME} rubric`,
    description: 'Course rubric reconstructed from the provided A8 grading workbook.',
    metrics: COHORT_A5_A8_EVALUATION_METRICS,
    rejection_reasons: [],
  },
  prompt: {
    name: `${COHORT_A5_A8_PROFILE_NAME} instructions`,
    description: 'Independent, PDF-grounded grading instructions for the A5/A8 comparison.',
    prompt_template: COHORT_A5_A8_PROMPT_TEMPLATE,
    visual_prompt_template: null,
    guidance_prompt: COHORT_A5_A8_GUIDANCE_PROMPT,
  },
}
