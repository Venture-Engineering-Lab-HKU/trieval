import { VENTURE_PITCH_REVIEW_RUBRICS } from '@/lib/profiles/default-venture-profile'

export type PitchImprovementFocus = 'Business evidence' | 'Pitch presentation' | 'Source material'

type CriterionGuidance = {
  focus: Exclude<PitchImprovementFocus, 'Source material'>
  nextStep: string
}

// Suggested checks for the built-in rubric, not findings about a business or
// replacement judge opinions. Missing support in a pitch does not prove that
// the founder has not done the work. No model call or score change is needed.
const GUIDANCE: Record<string, CriterionGuidance> = {
  market_scale: {
    focus: 'Business evidence',
    nextStep: 'Define your first customer segment. Show how many customers you can reach, with dated sources and clear assumptions.',
  },
  traction_validation: {
    focus: 'Business evidence',
    nextStep: 'Show actual use, pilots or sales with dates and customer counts. Keep achieved results separate from interest and forecasts.',
  },
  business_model: {
    focus: 'Business evidence',
    nextStep: 'Identify who pays, the price and delivery costs. Test whether target customers will pay that price; label untested assumptions.',
  },
  team_execution: {
    focus: 'Business evidence',
    nextStep: 'Connect each role to relevant work already delivered. Name any skill gap and how you plan to cover it.',
  },
  fundraising_ask: {
    focus: 'Business evidence',
    nextStep: 'Link the amount requested to specific costs, runway and measurable milestones. State the assumptions behind the budget.',
  },
  moat_competition: {
    focus: 'Business evidence',
    nextStep: 'Ask target customers how they solve this today. Compare those alternatives and show evidence for why they would switch to you.',
  },
  quant_metrics: {
    focus: 'Business evidence',
    nextStep: 'Give each important number a source, date, unit and sample size or calculation. Label estimates and explain their limits.',
  },
  customer_validation: {
    focus: 'Business evidence',
    nextStep: 'Show customer interviews, pilot results or purchase decisions with context. If you have none, test the need with target customers and record objections.',
  },
  commercial_proof: {
    focus: 'Business evidence',
    nextStep: 'Separate paid sales from pipeline and forecasts. Show the period, customer context and costs behind commercial results.',
  },
  experiment_proof: {
    focus: 'Business evidence',
    nextStep: 'Choose one uncertain claim and a small test. Decide beforehand what result would support or challenge it, then record what you learn.',
  },
  repeatability: {
    focus: 'Business evidence',
    nextStep: 'Test one acquisition channel more than once. Compare conversion, retention and cost, including the dates and limits of each test.',
  },
  pain_urgency: {
    focus: 'Business evidence',
    nextStep: 'Ask target customers about a recent instance of the problem, its cost and their current workaround. Use those observations to check urgency.',
  },
  customer_empathy: {
    focus: 'Business evidence',
    nextStep: 'Describe a specific customer situation using observations or interviews. Include constraints and needs that differ between customers.',
  },
  story_flow: {
    focus: 'Pitch presentation',
    nextStep: 'Connect the problem, solution, supporting evidence and next step. Ask an unfamiliar reader to explain that sequence back to you.',
  },
  confidence: {
    focus: 'Business evidence',
    nextStep: 'Check each major claim against its source. Separate results from promises and state uncertainties instead of making the wording more confident.',
  },
  clarity: {
    focus: 'Pitch presentation',
    nextStep: 'Explain who the product serves, what it does and the benefit in plain language. Ask an unfamiliar reader to describe it back to you.',
  },
  gtm: {
    focus: 'Business evidence',
    nextStep: 'Pick a first buyer and channel. Run a small outreach test and record responses, conversion and the assumptions that remain untested.',
  },
  milestones: {
    focus: 'Business evidence',
    nextStep: 'Give each next milestone a measurable result, owner and date. State what evidence would make you continue, change direction or stop.',
  },
  feasibility: {
    focus: 'Business evidence',
    nextStep: 'Identify the hardest delivery assumption. Test a small prototype under realistic conditions and record failures as well as successes.',
  },
  risk_mitigation: {
    focus: 'Business evidence',
    nextStep: 'Name the main risks, the planned response and who owns it. Keep planned safeguards separate from controls already tested.',
  },
  defensibility: {
    focus: 'Business evidence',
    nextStep: 'Explain what would be hard to copy and why. Support that claim with evidence and describe how competitors could respond.',
  },
  slide_design: {
    focus: 'Pitch presentation',
    nextStep: 'Check readability at normal viewing size. Reduce crowded text and improve contrast, spacing and consistent type sizes.',
  },
  information_hierarchy: {
    focus: 'Pitch presentation',
    nextStep: 'Give each slide one clear main message. Make key facts easy to scan while keeping limitations beside the claims they qualify.',
  },
  demo_quality: {
    focus: 'Pitch presentation',
    nextStep: 'Show the user input, product steps and output in order. Label mockups and prototypes honestly; a demo alone does not prove customer benefit.',
  },
  visual_evidence: {
    focus: 'Pitch presentation',
    nextStep: 'Add readable labels, dates, units and sources to charts or proof visuals. Check that scales and logos do not imply unsupported results.',
  },
  brand_trust: {
    focus: 'Pitch presentation',
    nextStep: 'Use consistent names and presentation. Attribute sources and distinguish real relationships or results from examples and plans.',
  },
}

export function pitchImprovementGuidance(categoryId: string, criterionId: string) {
  const criterion = VENTURE_PITCH_REVIEW_RUBRICS
    .find((rubric) => rubric.id === categoryId)?.criteria.find((item) => item.id === criterionId)
  const guidance = GUIDANCE[criterionId]
  return criterion && guidance ? { ...guidance, criterionName: criterion.name } : null
}
