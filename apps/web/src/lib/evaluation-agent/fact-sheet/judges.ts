import { FACT_SECTIONS, questionsForSection, type FactSectionId } from './questions'
import type { FactJudge } from './types'

// Trieval's ten default judges (migration 42, J101-J110) as settings instead
// of persona prompts.
//
// Weights: the judges' compiled priorities from 2026-10-23, mapped onto the
// fact questions (critical 9, important 3, minor 1, ignored 0), listed in
// question order per section. Critical facts are the deal-breakers: if every
// reading says one is absent, the judge's score is capped at the middle of
// the scale. In the 2026-12-10 bench this kept judges distinct (0.77 ranking
// agreement between judges) while staying stable across reading models (0.85).
//
// Backing bar: the production "back it" line of 7.0, moved by the same
// strictness and risk-tolerance offset that judge-owned-scoring.ts applies
// to scores today. A stricter judge needs a higher score.

const CRITICAL = 9

type SectionWeights = Record<FactSectionId, number[]>

type JudgeSettings = {
  id: string
  name: string
  role: string
  strictness: number
  riskTolerance: number
  weights: SectionWeights
}

function byQuestion(weights: SectionWeights): Record<string, number> {
  const result: Record<string, number> = {}
  for (const section of FACT_SECTIONS) {
    const questions = questionsForSection(section.id)
    const values = weights[section.id]
    if (values.length !== questions.length) {
      throw new Error(`Expected ${questions.length} ${section.name} weights, got ${values.length}`)
    }
    questions.forEach((question, index) => {
      result[question.id] = values[index]
    })
  }
  return result
}

/** Production stance offset: (3 - strictness) x 0.4075 + (riskTolerance - 3) x 0.37775. */
export function backingBar(strictness: number, riskTolerance: number): number {
  const offset = (3 - strictness) * 0.4075 + (riskTolerance - 3) * 0.37775
  return Math.round((7 - offset) * 10) / 10
}

function judge(settings: JudgeSettings): FactJudge {
  const weights = byQuestion(settings.weights)
  return {
    id: settings.id,
    name: settings.name,
    role: settings.role,
    strictness: settings.strictness,
    riskTolerance: settings.riskTolerance,
    weights,
    dealBreakers: Object.keys(weights).filter((questionId) => weights[questionId] === CRITICAL),
    backingBar: backingBar(settings.strictness, settings.riskTolerance),
  }
}

// Section weights: novelty n1-n3, market m1-m6, solution s1-s6, team t1-t5.
export const FACT_JUDGES: FactJudge[] = [
  judge({
    id: 'J101', name: 'Maya', role: 'Early-Stage Vision Investor', strictness: 2, riskTolerance: 5,
    weights: { novelty: [3, 3, 9], market: [9, 3, 9, 3, 1, 3], solution: [3, 1, 3, 1, 1, 9], team: [9, 9, 3, 9, 1] },
  }),
  judge({
    id: 'J102', name: 'Daniel', role: 'Financial Risk Reviewer', strictness: 5, riskTolerance: 1,
    weights: { novelty: [1, 1, 3], market: [3, 0, 3, 1, 9, 9], solution: [3, 9, 9, 3, 9, 3], team: [1, 1, 9, 3, 3] },
  }),
  judge({
    id: 'J103', name: 'Priya', role: 'Technical Diligence Partner', strictness: 4, riskTolerance: 3,
    weights: { novelty: [9, 9, 0], market: [3, 1, 0, 9, 3, 1], solution: [9, 3, 9, 0, 3, 9], team: [3, 3, 1, 3, 0] },
  }),
  judge({
    id: 'J104', name: 'Elena', role: 'Design Story Operator', strictness: 3, riskTolerance: 4,
    weights: { novelty: [1, 1, 3], market: [9, 9, 3, 1, 3, 3], solution: [3, 9, 9, 1, 3, 1], team: [3, 3, 9, 3, 1] },
  }),
  judge({
    id: 'J105', name: 'Marcus', role: 'Market Adoption Reviewer', strictness: 4, riskTolerance: 3,
    weights: { novelty: [1, 1, 9], market: [9, 3, 9, 1, 9, 3], solution: [1, 9, 9, 3, 3, 1], team: [1, 1, 9, 3, 3] },
  }),
  judge({
    id: 'J106', name: 'Nora', role: 'Product-Led Growth Reviewer', strictness: 3, riskTolerance: 4,
    weights: { novelty: [1, 1, 0], market: [9, 3, 0, 1, 3, 3], solution: [3, 9, 9, 1, 1, 1], team: [1, 1, 3, 1, 1] },
  }),
  judge({
    id: 'J107', name: 'Isaac', role: 'Enterprise Sales Operator', strictness: 4, riskTolerance: 2,
    weights: { novelty: [1, 1, 3], market: [9, 3, 3, 1, 9, 9], solution: [3, 9, 9, 3, 3, 1], team: [3, 3, 9, 3, 3] },
  }),
  judge({
    id: 'J108', name: 'Sofia', role: 'Impact & Mission Reviewer', strictness: 3, riskTolerance: 4,
    weights: { novelty: [1, 1, 1], market: [9, 9, 1, 1, 1, 3], solution: [9, 9, 9, 1, 9, 1], team: [3, 3, 3, 3, 1] },
  }),
  judge({
    id: 'J109', name: 'Omar', role: 'Founder Resilience Reviewer', strictness: 3, riskTolerance: 4,
    weights: { novelty: [1, 1, 0], market: [3, 3, 0, 1, 9, 3], solution: [3, 9, 3, 3, 3, 1], team: [9, 9, 3, 9, 3] },
  }),
  judge({
    id: 'J110', name: 'Lina', role: 'Data & Metrics Reviewer', strictness: 4, riskTolerance: 3,
    weights: { novelty: [3, 3, 3], market: [3, 1, 3, 3, 9, 9], solution: [3, 9, 9, 3, 9, 3], team: [1, 1, 9, 3, 3] },
  }),
]
