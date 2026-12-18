import type { BenchmarkComparison, DeckRubricSummary } from '@/lib/evaluation-agent/blind-rubric/core'

// What the team's Rubric tab shows (GET /api/cohorts/[id]/rubric).

export type RubricBoardRow = DeckRubricSummary & {
  deckId: string
  startup: string
  failed: number
  hidden: Record<string, number> | null
  leftover: string[]
  pagesFromImages: number[]
  benchmark: { source: string; scale: string | null; scores: Record<string, number>; recommended: boolean | null } | null
}

export type RubricBoard = {
  version: string
  name: string
  model: string
  criteria: Array<{ id: string; label: string }>
  runsPerDeck: number
  rows: RubricBoardRow[]
  remaining: number
  benchmarkSources: string[]
  comparisons: BenchmarkComparison[]
  orderMeans: Record<string, number | null>
}

