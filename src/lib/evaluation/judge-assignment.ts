import type { SupabaseClient } from '@supabase/supabase-js'
import {
  judgeMatchesComparisonTrack,
  type ComparisonTrack,
} from '@/lib/workspace/comparison-track'

export const AUTO_ASSIGNMENT_PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

const TARGET_WORKLOAD = 55
const MAX_WORKLOAD = 56

type DeckAssignmentContext = {
  team_id: string
  version: string
}

export type AssignableJudge = {
  judge_id: string
  current_workload: number
  comparison_tracks?: string[] | null
  expertise?: string | null
  traits?: unknown
}

async function loadDeckAssignmentContext(
  db: SupabaseClient,
  deckId: string
): Promise<DeckAssignmentContext> {
  const { data: deck, error } = await db
    .from('decks')
    .select('team_id, version')
    .eq('deck_id', deckId)
    .single()

  if (error || !deck) {
    throw new Error('Deck not found')
  }

  return deck as DeckAssignmentContext
}

async function loadConflictingJudgeIds(
  db: SupabaseClient,
  deck: DeckAssignmentContext
): Promise<string[]> {
  const { data: conflictingAssignments, error } = await db
    .from('assignments')
    .select(`
      judge_id,
      decks!inner (
        team_id,
        version
      )
    `)
    .eq('decks.team_id', deck.team_id)
    .neq('decks.version', deck.version)

  if (error) {
    throw new Error('Failed to fetch conflicting judge assignments')
  }

  return Array.from(
    new Set(
      (conflictingAssignments || [])
        .map((assignment) => assignment.judge_id)
        .filter((value): value is string => Boolean(value))
    )
  )
}

export async function selectAutoAssignmentJudges(
  db: SupabaseClient,
  deckId: string,
  options?: {
    track?: ComparisonTrack
    limit?: number
  }
): Promise<AssignableJudge[]> {
  const limit = options?.limit || AUTO_ASSIGNMENT_PANEL_NAMES.length
  const deck = await loadDeckAssignmentContext(db, deckId)
  const conflictingJudgeIds = await loadConflictingJudgeIds(db, deck)

  const { data: judges, error } = await db
    .from('judges')
    .select('judge_id, current_workload, comparison_tracks, expertise, traits')
    .lt('current_workload', MAX_WORKLOAD)
    .order('current_workload', { ascending: true })

  if (error || !judges) {
    throw new Error('Failed to load available judges')
  }

  const candidateJudges = (judges as AssignableJudge[])
    .filter((judge) => !conflictingJudgeIds.includes(judge.judge_id))
    .filter((judge) =>
      options?.track ? judgeMatchesComparisonTrack(judge, options.track) : true
    )

  if (candidateJudges.length < limit) {
    throw new Error(
      options?.track
        ? `Not enough available judges for track ${options.track}`
        : 'Not enough available judges with capacity'
    )
  }

  return candidateJudges
    .sort((a, b) => {
      const aUnderTarget = (a.current_workload || 0) < TARGET_WORKLOAD
      const bUnderTarget = (b.current_workload || 0) < TARGET_WORKLOAD

      if (aUnderTarget && !bUnderTarget) return -1
      if (!aUnderTarget && bUnderTarget) return 1

      return (a.current_workload || 0) - (b.current_workload || 0)
    })
    .slice(0, limit)
}

export async function incrementJudgeWorkloads(
  db: SupabaseClient,
  judges: Array<{ judge_id: string; current_workload: number }>
) {
  const workloadDeltas = new Map<string, { current_workload: number; delta: number }>()

  for (const judge of judges) {
    const existing = workloadDeltas.get(judge.judge_id)
    if (existing) {
      existing.delta += 1
      continue
    }

    workloadDeltas.set(judge.judge_id, {
      current_workload: judge.current_workload || 0,
      delta: 1,
    })
  }

  for (const [judgeId, entry] of workloadDeltas.entries()) {
    const nextWorkload = entry.current_workload + entry.delta
    const { error } = await db
      .from('judges')
      .update({ current_workload: nextWorkload })
      .eq('judge_id', judgeId)

    if (error) {
      throw new Error(`Failed to increment workload for judge ${judgeId}`)
    }
  }
}
