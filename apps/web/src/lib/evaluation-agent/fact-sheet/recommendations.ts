import { FACT_SHEET_LAB_CONFIG } from './config'
import { FACT_JUDGES } from './judges'
import { FACT_SHEET_UNTRUSTED_NOTE, FactSheetFormatError } from './prompt'
import { FACT_QUESTIONS, factQuestion } from './questions'
import type { FactJudge, FactRecommendation, FactSheet } from './types'

// Founder-facing recommendations, written after scoring. Code picks the facts
// that cost the deck the most points across the judges; the writer named in
// config.ts (DeepSeek) only words what to change, from the deck text. Nothing
// here feeds a score, and the writer never sees a judge, weight or score.

const MAX_TITLE_CHARACTERS = 120
const MAX_ACTION_CHARACTERS = 600
const QUESTION_ORDER = new Map(FACT_QUESTIONS.map((question, index) => [question.id, index]))

export type RecommendationTarget = {
  factId: string
  label: string
  question: string
  /** What the deck shows now: the kept answer. */
  current: string
  /** The options above the kept answer, best last. */
  better: string[]
  quote: string | null
  /** Score points the fact costs the average judge, on the 1 to 10 scale. */
  pointsLost: number
  /** Judges for whom the fact is critical (weight 9). */
  criticalFor: string[]
}

/**
 * The facts that cost the deck the most. A judge's score is 1 + 9 × (weighted
 * mean of answered facts), so a fact costs that judge 9 × weight × (1 − fraction)
 * ÷ (its total answered weight). Averaged over the judges; unanswered facts and
 * facts already at their best option are skipped.
 */
export function recommendationTargets(
  sheet: FactSheet,
  judges: FactJudge[] = FACT_JUDGES,
  limit: number = FACT_SHEET_LAB_CONFIG.recommendations.maxItems,
): RecommendationTarget[] {
  const answered = sheet.facts.filter((fact) => fact.fraction !== null && fact.value !== null)
  const totals = judges.map((judge) => answered.reduce((sum, fact) => sum + (judge.weights[fact.id] ?? 0), 0))
  return answered
    .filter((fact) => (fact.fraction as number) < 1)
    .map((fact): RecommendationTarget => {
      const gap = 1 - (fact.fraction as number)
      const lost = judges.reduce((sum, judge, index) => (
        totals[index] > 0 ? sum + (9 * (judge.weights[fact.id] ?? 0) * gap) / totals[index] : sum
      ), 0) / Math.max(judges.length, 1)
      const question = factQuestion(fact.id)
      return {
        factId: fact.id,
        label: fact.label,
        question: question?.question ?? fact.label,
        current: fact.answer ?? '',
        better: question ? question.options.slice((fact.value as number) + 1) : [],
        quote: fact.quote,
        pointsLost: Math.round(lost * 100) / 100,
        criticalFor: judges.filter((judge) => judge.dealBreakers.includes(fact.id)).map((judge) => judge.name),
      }
    })
    .filter((target) => target.pointsLost > 0)
    .sort((left, right) => right.pointsLost - left.pointsLost
      || (QUESTION_ORDER.get(left.factId) ?? 0) - (QUESTION_ORDER.get(right.factId) ?? 0))
    .slice(0, limit)
}

function targetBlock(target: RecommendationTarget): string {
  return [
    `${target.factId}: ${target.label}. ${target.question}`,
    `  The deck now shows: ${target.current}`,
    `  Stronger decks show: ${target.better.join(' / ')}`,
    target.quote ? `  From the deck: "${target.quote}"` : '  No supporting quote was found in the deck.',
  ].join('\n')
}

export function buildRecommendationPrompt(deckText: string, targets: RecommendationTarget[]): string {
  return [
    'You help a startup founder improve their pitch deck before investors see it.',
    'A fact check of the deck found the gaps below, the most costly first. For each gap, write one recommendation: a short title and one or two sentences on what to add or change in the deck.',
    'Build on what the deck already says and point to the content to change. Never invent numbers, customers, partners or other facts about the startup; say what evidence to add instead.',
    'Write to the founder as "you". Do not mention scores, points, judges or this check.',
    '',
    'Pitch deck text:',
    '<deck>',
    deckText,
    '</deck>',
    '',
    'Gaps:',
    targets.map(targetBlock).join('\n\n'),
    '',
    FACT_SHEET_UNTRUSTED_NOTE,
  ].join('\n')
}

export function recommendationSchema(targets: RecommendationTarget[]): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['recommendations'],
    properties: {
      recommendations: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['fact', 'title', 'action'],
          properties: {
            fact: { type: 'string', enum: targets.map((target) => target.factId) },
            title: { type: 'string' },
            action: { type: 'string' },
          },
        },
      },
    },
  }
}

function clean(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : ''
}

/** One recommendation per target, in target order. Unknown facts, repeats and empty entries are dropped. */
export function parseRecommendations(value: Record<string, unknown>, targets: RecommendationTarget[]): FactRecommendation[] {
  const written = new Map<string, { title: string; action: string }>()
  for (const entry of Array.isArray(value.recommendations) ? value.recommendations : []) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const fact = clean(record.fact, 20)
    const title = clean(record.title, MAX_TITLE_CHARACTERS)
    const action = clean(record.action, MAX_ACTION_CHARACTERS)
    if (fact && title && action && !written.has(fact)) written.set(fact, { title, action })
  }
  const items = targets.flatMap((target): FactRecommendation[] => {
    const text = written.get(target.factId)
    return text ? [{ factId: target.factId, label: target.label, ...text, pointsLost: target.pointsLost, criticalFor: target.criticalFor }] : []
  })
  if (!items.length) throw new FactSheetFormatError('The writer returned no usable recommendations')
  return items
}
