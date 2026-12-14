import { FACT_QUESTIONS } from './questions'
import type { FactJudge, FactResult, FactSheet, JudgeFactNote, JudgeVerdict } from './types'

// All scoring happens here, in code. A judge is data (fact weights,
// deal-breakers and a backing bar), so the same fact sheet always gives the
// same judge the same score, and no model sees a judge persona.

/** Middle of the 1 to 10 scale: 50/100 in the research bench. */
export const DEAL_BREAKER_CAP = 5.5
const NOTE_COUNT = 3

function oneDecimal(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10
}

/** 0 (worst option on every fact) maps to 1, 1 (best on every fact) maps to 10. */
export function scaleToTen(fraction: number): number {
  return oneDecimal(1 + 9 * fraction)
}

export function neutralWeights(): Record<string, number> {
  return Object.fromEntries(FACT_QUESTIONS.map((question) => [question.id, question.weight]))
}

export type WeightedScore = {
  /** 1 to 10, or null when no weighted fact has an answer. */
  score: number | null
  totalWeight: number
  answeredWeight: number
  agreedWeight: number
}

/** Weighted mean of the answered facts. Unanswered facts are left out, not counted as zero. */
export function weightedScore(facts: FactResult[], weights: Record<string, number>): WeightedScore {
  let totalWeight = 0
  let answeredWeight = 0
  let agreedWeight = 0
  let sum = 0
  for (const fact of facts) {
    const weight = weights[fact.id] ?? 0
    if (weight <= 0) continue
    totalWeight += weight
    if (fact.fraction === null) continue
    answeredWeight += weight
    sum += weight * fact.fraction
    if (fact.agreement === 'agreed') agreedWeight += weight
  }
  return {
    score: answeredWeight > 0 ? scaleToTen(sum / answeredWeight) : null,
    totalWeight,
    answeredWeight,
    agreedWeight,
  }
}

function note(fact: FactResult): JudgeFactNote {
  return { id: fact.id, label: fact.label, answer: fact.answer ?? 'No answer' }
}

/** Facts that carry the most weight for this judge, best answered first or worst answered first. */
function notes(facts: FactResult[], judge: FactJudge, kind: 'strengths' | 'gaps'): JudgeFactNote[] {
  return facts
    .filter((fact) => fact.fraction !== null && (judge.weights[fact.id] ?? 0) > 0)
    .filter((fact) => kind === 'strengths' ? (fact.fraction as number) > 0.5 : (fact.fraction as number) < 0.5)
    .map((fact) => {
      const weight = judge.weights[fact.id]
      const fraction = fact.fraction as number
      return { fact, rank: weight * (kind === 'strengths' ? fraction : 1 - fraction) }
    })
    .sort((left, right) => right.rank - left.rank)
    .slice(0, NOTE_COUNT)
    .map(({ fact }) => note(fact))
}

export function judgeVerdict(sheet: FactSheet, judge: FactJudge): JudgeVerdict {
  const weighted = weightedScore(sheet.facts, judge.weights)
  const byId = new Map(sheet.facts.map((fact) => [fact.id, fact]))
  const dealBreakers = judge.dealBreakers
    .map((id) => byId.get(id))
    .filter((fact): fact is FactResult => Boolean(fact?.surelyAbsent))
    .map((fact) => ({ id: fact.id, label: fact.label }))
  const uncappedScore = weighted.score
  const score = uncappedScore === null
    ? null
    : dealBreakers.length > 0 ? Math.min(uncappedScore, DEAL_BREAKER_CAP) : uncappedScore

  return {
    judgeId: judge.id,
    name: judge.name,
    role: judge.role,
    score,
    uncappedScore,
    dealBreakers,
    backingBar: judge.backingBar,
    backs: score === null ? null : score >= judge.backingBar,
    confidence: weighted.totalWeight > 0 ? weighted.agreedWeight / weighted.totalWeight : 0,
    missingWeight: weighted.totalWeight > 0 ? (weighted.totalWeight - weighted.answeredWeight) / weighted.totalWeight : 0,
    strengths: notes(sheet.facts, judge, 'strengths'),
    gaps: notes(sheet.facts, judge, 'gaps'),
  }
}
