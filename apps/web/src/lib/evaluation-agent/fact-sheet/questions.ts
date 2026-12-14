// Fixed fact questions for the fact-sheet judge lab.
//
// Every deck gets the same questions. Each answer is an ordered option
// (worst first) plus a verbatim quote from the deck. The reading models never
// give a number: code turns answers into scores. The bank is based on the
// "Jev v3" research judge (judge-experiment 2026-11-16/2026-12-10); the four
// questions that Claude and DeepSeek disagreed on most often (traction,
// access to customers, who pays, risks) were rewritten as observable checks.

export const FACT_SHEET_VERSION = 'fact-sheet-v1'

export type FactSectionId = 'novelty' | 'market' | 'solution' | 'team'

export type FactQuestion = {
  id: string
  section: FactSectionId
  /** Short label for tables. */
  label: string
  question: string
  /** Ordered options, worst first. Option 0 always means "not shown". */
  options: string[]
  /** Neutral weight used when no judge is applied. */
  weight: number
}

export const FACT_SECTIONS: Array<{ id: FactSectionId; name: string }> = [
  { id: 'novelty', name: 'Novelty' },
  { id: 'market', name: 'Market' },
  { id: 'solution', name: 'Solution' },
  { id: 'team', name: 'Team' },
]

export const FACT_QUESTIONS: FactQuestion[] = [
  {
    id: 'n1',
    section: 'novelty',
    label: 'Names alternatives',
    question: 'Which existing alternatives does the deck name?',
    options: [
      'None',
      'Only a generic category ("other apps", "traditional methods")',
      'One or two named companies or products',
      'Three or more named alternatives, or a comparison table',
    ],
    weight: 1,
  },
  {
    id: 'n2',
    section: 'novelty',
    label: 'How it differs',
    question: 'How does the deck say it differs from those alternatives?',
    options: [
      'No difference stated',
      'Generic claims only (better UX, cheaper, AI-powered, all-in-one)',
      'A specific difference in feature, method, price or target user',
      'A specific difference backed by evidence (test result, comparison numbers, customer feedback)',
    ],
    weight: 2,
  },
  {
    id: 'n3',
    section: 'novelty',
    label: 'Why now',
    question: 'Does the deck name why this is possible or needed now?',
    options: ['No', 'A vague trend', 'A named trend, technology or regulation with a figure or date'],
    weight: 1,
  },
  {
    id: 'm1',
    section: 'market',
    label: 'Problem is real',
    question: 'What evidence is there that the problem is real?',
    options: [
      'Asserted only',
      'Secondary statistics or articles',
      'Own research with a count (interviews, surveys, pilots)',
      'Own research with a count AND the pain quantified (money, time lost, willingness to pay)',
    ],
    weight: 2,
  },
  {
    id: 'm2',
    section: 'market',
    label: 'Beachhead',
    question: 'How specific is the beachhead / first customer group?',
    options: [
      'Not stated',
      'A broad group ("SMEs", "young people in Thailand")',
      'A specific group with defining traits',
      'A specific group, sized with a number, with a named way to reach it',
    ],
    weight: 2,
  },
  {
    id: 'm3',
    section: 'market',
    label: 'Market size',
    question: 'How is the market sized?',
    options: [
      'Not sized',
      'One large number (total market only)',
      'TAM/SAM/SOM, or size plus growth rate',
      'Bottom-up sizing (units x price) or figures with named sources',
    ],
    weight: 1,
  },
  {
    id: 'm4',
    section: 'market',
    label: 'Competition',
    question: 'How does the deck handle competition and entry barriers?',
    options: [
      'Not covered',
      'Lists competitors only',
      'Explains its position against competitors',
      'Also addresses entry barriers or how incumbents would respond',
    ],
    weight: 1,
  },
  {
    id: 'm5',
    section: 'market',
    label: 'Customers will pay',
    question: 'What evidence is there that customers will pay?',
    options: [
      'None',
      'A price or business model only',
      'Survey willingness to pay, letters of intent, or unpaid pilots',
      'Paying customers or revenue figures',
    ],
    weight: 2,
  },
  {
    id: 'm6',
    section: 'market',
    label: 'Who pays',
    question: 'Does the deck say who pays for the product?',
    options: [
      'Not stated',
      'A paying party is named (for example "hospitals pay a subscription"), but not how it will be sold to',
      'The paying party is named and the deck says how it will be sold to (sales channel, pricing route or contract type)',
    ],
    weight: 1,
  },
  {
    id: 's1',
    section: 'solution',
    label: 'Product stage',
    question: 'What stage is the product at?',
    options: [
      'Idea or concept only',
      'Mock-ups or designs',
      'Working prototype or MVP shown',
      'Launched product with real users',
    ],
    weight: 2,
  },
  {
    id: 's2',
    section: 'solution',
    label: 'Traction',
    question:
      "What is the strongest usage or customer evidence the deck reports for its own product? Count only figures about this company's product, never market statistics.",
    options: [
      'None reported',
      'Interest only: waitlist sign-ups, letters of intent, or pilots without results',
      'Current users, customers or revenue given as a number at one point in time',
      'Two or more dated figures showing change over time (for example monthly users or revenue)',
    ],
    weight: 2,
  },
  {
    id: 's3',
    section: 'solution',
    label: 'Go-to-market',
    question: 'How concrete is the go-to-market plan?',
    options: [
      'None',
      'Channels listed',
      'Channels with targets, budget or timeline',
      'A channel already tested, with results (conversion, cost per customer)',
    ],
    weight: 1,
  },
  {
    id: 's4',
    section: 'solution',
    label: 'Financial plan',
    question: 'What financial plan is shown?',
    options: [
      'None',
      'Roadmap milestones without numbers',
      'Revenue projections or unit economics',
      'Unit economics plus a funding ask with use of funds',
    ],
    weight: 1,
  },
  {
    id: 's5',
    section: 'solution',
    label: 'Risks',
    question:
      'Does the deck name specific risks to the business? A general promise (for example "we will compete on quality") is not a named risk.',
    options: [
      'No risks named',
      'At least one specific risk named, with no plan to handle it',
      'At least one specific risk named together with a stated way to reduce or handle it',
    ],
    weight: 1,
  },
  {
    id: 's6',
    section: 'solution',
    label: 'Copy protection',
    question: 'What protects the solution from copying?',
    options: [
      'Nothing stated',
      'Claims it is hard to copy',
      'Patent, trade secret, proprietary data or exclusive partnership named',
    ],
    weight: 0.5,
  },
  {
    id: 't1',
    section: 'team',
    label: 'Team shown',
    question: 'How is the team presented?',
    options: [
      'No named team',
      'Names or roles only',
      'Named people with roles covering both business and technical sides',
      'As before, plus named advisors or mentors',
    ],
    weight: 1,
  },
  {
    id: 't2',
    section: 'team',
    label: 'Team experience',
    question: 'What relevant experience does the team show?',
    options: [
      'None stated',
      'General background only (degrees, generic skills)',
      'Experience in this industry with years or company names',
      'Prior startup, exit, or direct first-hand experience of this exact problem',
    ],
    weight: 2,
  },
  {
    id: 't3',
    section: 'team',
    label: 'Access to customers',
    question: 'Does the deck name specific organisations or people that give the team access to its first customers?',
    options: [
      'No access to customers mentioned',
      'Access claimed in general terms ("strong network", "partnerships with hospitals")',
      'At least one named partner, channel, distributor or early customer',
    ],
    weight: 1,
  },
  {
    id: 't4',
    section: 'team',
    label: 'Team executing',
    question: 'Does the deck show the team executing?',
    options: ['No', 'Plans only', 'Milestones already achieved, with dates'],
    weight: 1,
  },
  {
    id: 't5',
    section: 'team',
    label: 'Capital',
    question: 'What capital or resources does the team have?',
    options: ['None stated', 'A funding plan only', 'Capital raised, grants won, or own investment stated'],
    weight: 1,
  },
]

export const FACT_QUESTION_IDS = FACT_QUESTIONS.map((question) => question.id)

export function factQuestion(id: string): FactQuestion | undefined {
  return FACT_QUESTIONS.find((question) => question.id === id)
}

export function questionsForSection(section: FactSectionId): FactQuestion[] {
  return FACT_QUESTIONS.filter((question) => question.section === section)
}

/** Answer letters shown to the reading model, worst first. */
export const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const
