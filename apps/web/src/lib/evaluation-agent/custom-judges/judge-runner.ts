// Run an owner-written judge over decks: one call per deck x criterion x repeat.
//
// Repeats are on by default (2) because a judge that gives the same deck two
// different scores is noise, and you only find out by asking twice. Every deck
// is sent under the same neutral file name so names like "Airbnb.pdf" cannot
// leak into the score.

import { assertValidJudgeSpec, type CustomJudgeSpec } from './judge-spec'
import {
  buildCriterionPrompt,
  criterionResponseSchema,
  parseCriterionResponse,
  scoreOverall,
  type CriterionJudgement,
  type OverallResult,
} from './judge-prompt'

export const NEUTRAL_DECK_FILE_NAME = 'deck.pdf'
export const DEFAULT_REPEATS = 2

export type JudgeModelCall = (input: {
  fileBytes: Uint8Array
  fileName: string
  prompt: string
  schema: Record<string, unknown>
  label: string
}) => Promise<unknown>

export type DeckInput = { deck: string; bytes: Uint8Array }

export type DeckRun = {
  deck: string
  repeat: number
  judgements: CriterionJudgement[]
  errors: { criterion_id: string; message: string }[]
} & OverallResult

export type CustomJudgeRun = {
  spec_id: string
  spec_version: string
  model: string
  started_at: string
  repeats: number
  runs: DeckRun[]
}

export function estimateCalls(spec: CustomJudgeSpec, deckCount: number, repeats = DEFAULT_REPEATS): number {
  return spec.criteria.length * deckCount * repeats
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await fn(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

export async function runCustomJudge(input: {
  spec: unknown
  decks: DeckInput[]
  callModel: JudgeModelCall
  model: string
  repeats?: number
  concurrency?: number
  now?: () => Date
}): Promise<CustomJudgeRun> {
  const spec = assertValidJudgeSpec(input.spec)
  const repeats = Math.max(1, Math.floor(input.repeats ?? DEFAULT_REPEATS))
  const startedAt = (input.now ? input.now() : new Date()).toISOString()

  const cells = input.decks.flatMap((deck) =>
    Array.from({ length: repeats }, (_, repeatIndex) =>
      spec.criteria.map((criterion) => ({ deck, repeat: repeatIndex + 1, criterion })),
    ).flat(),
  )

  const outcomes = await mapWithConcurrency(cells, input.concurrency ?? 6, async (cell) => {
    try {
      const raw = await input.callModel({
        fileBytes: cell.deck.bytes,
        fileName: NEUTRAL_DECK_FILE_NAME,
        prompt: buildCriterionPrompt(spec, cell.criterion),
        schema: criterionResponseSchema(cell.criterion),
        label: `custom judge ${spec.id} ${cell.criterion.id} r${cell.repeat}`,
      })
      return { cell, judgement: parseCriterionResponse(cell.criterion, raw) }
    } catch (error) {
      return { cell, error: error instanceof Error ? error.message : String(error) }
    }
  })

  const runs: DeckRun[] = []
  for (const deck of input.decks) {
    for (let repeat = 1; repeat <= repeats; repeat += 1) {
      const mine = outcomes.filter((outcome) => outcome.cell.deck === deck && outcome.cell.repeat === repeat)
      const judgements = mine.flatMap((outcome) => ('judgement' in outcome && outcome.judgement ? [outcome.judgement] : []))
      const errors = mine.flatMap((outcome) => ('error' in outcome && outcome.error ? [{ criterion_id: outcome.cell.criterion.id, message: outcome.error }] : []))
      const overall: OverallResult = errors.length > 0
        ? { overall: null, would_back: null, capped_by: [], unjudgeable: [] }
        : scoreOverall(spec, judgements)
      runs.push({ deck: deck.deck, repeat, judgements, errors, ...overall })
    }
  }

  return { spec_id: spec.id, spec_version: spec.version, model: input.model, started_at: startedAt, repeats, runs }
}
