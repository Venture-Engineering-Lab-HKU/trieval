import type { SupabaseClient } from '@supabase/supabase-js'
import type { LLMProvider } from '@/lib/types'
import {
  normalizeComparisonTrack,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/comparison-track'

export const COMPARISON_GROUP_PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

export const COMPARISON_GROUP_STATUSES = ['draft', 'running', 'completed', 'failed'] as const
export type ComparisonGroupStatus = (typeof COMPARISON_GROUP_STATUSES)[number]

const ALLOWED_LLM_PROVIDERS: readonly LLMProvider[] = [
  'openai-gpt4',
  'openai-gpt3.5',
  'deepseek',
  'grok-beta',
  'openai-gpt-oss-120b',
  'openai-gpt-oss-20b',
  'qwen-qwen3-32b',
  'moonshot-kimi-k2-instruct',
  'meta-llama-guard-4-12b',
  'openai-gpt4o',
  'openai-gpt4o-mini',
]

export function isAllowedComparisonProvider(value: unknown): value is LLMProvider {
  return typeof value === 'string' && ALLOWED_LLM_PROVIDERS.includes(value as LLMProvider)
}

export function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] || null) : value
}

export type ComparisonGroupRow = {
  group_id: string
  name: string
  track: ComparisonTrack
  status: ComparisonGroupStatus
  llm_provider: LLMProvider
  created_by_user_id?: string | null
  started_at?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
}

export type ComparisonGroupJudgeRow = {
  judge_id: string
  panel_name: string
  position: number
  judges?: {
    judge_id?: string
    name?: string
    current_workload?: number
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    comparison_tracks?: string[] | null
    traits?: unknown
  } | {
    judge_id?: string
    name?: string
    current_workload?: number
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    comparison_tracks?: string[] | null
    traits?: unknown
  }[]
}

export type ComparisonDeckSummary = {
  deck_id: string
  team_id: string
  team_name: string
  version: string
  status: string
  file_url?: string | null
  created_at: string
  evaluations_count: number
  average_score: number | null
  pass_votes: number
  fail_votes: number
  pass_rate: string
  rank: number | null
}

export type ComparisonGroupSummary = {
  group: ComparisonGroupRow
  judges: Array<{
    judge_id: string
    panel_name: string
    position: number
    name: string
    current_workload: number
    title: string
    firm: string
    expertise: string
    years_in_vc: number
    comparison_tracks: ComparisonTrack[]
  }>
  decks: ComparisonDeckSummary[]
  totals: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

function safeNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

type DeckRow = {
  deck_id: string
  team_id: string
  version: string
  status: string
  file_url?: string | null
  created_at: string
  teams?: { team_name?: string } | { team_name?: string }[]
}

type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  assignments?: {
    assignment_id?: string
    deck_id?: string
    panel_name?: string | null
  } | {
    assignment_id?: string
    deck_id?: string
    panel_name?: string | null
  }[]
}

export async function fetchComparisonGroupSummary(
  db: SupabaseClient,
  groupId: string
): Promise<ComparisonGroupSummary | null> {
  const { data: group, error: groupError } = await db
    .from('comparison_groups')
    .select('*')
    .eq('group_id', groupId)
    .single()

  if (groupError || !group) {
    return null
  }

  const { data: groupJudges } = await db
    .from('comparison_group_judges')
    .select(`
      judge_id,
      panel_name,
      position,
      judges (
        judge_id,
        name,
        current_workload,
        title,
        firm,
        expertise,
        years_in_vc,
        comparison_tracks,
        traits
      )
    `)
    .eq('group_id', groupId)
    .order('position', { ascending: true })

  const judges = (groupJudges || []).map((row) => {
    const judge = asSingle(row.judges)
    const resolvedTracks = resolveJudgeComparisonTracks({
      comparison_tracks: judge?.comparison_tracks,
      expertise: judge?.expertise,
      traits: judge?.traits,
    })
    return {
      judge_id: row.judge_id,
      panel_name: row.panel_name,
      position: row.position,
      name: judge?.name || row.judge_id,
      current_workload: safeNumber(judge?.current_workload),
      title: judge?.title || '',
      firm: judge?.firm || '',
      expertise: judge?.expertise || '',
      years_in_vc: safeNumber(judge?.years_in_vc),
      comparison_tracks: resolvedTracks,
    }
  })

  const { data: decksData } = await db
    .from('decks')
    .select(`
      deck_id,
      team_id,
      version,
      status,
      file_url,
      created_at,
      teams (
        team_name
      )
    `)
    .eq('comparison_group_id', groupId)
    .order('created_at', { ascending: true })

  const decks = (decksData || []) as DeckRow[]
  const deckIds = decks.map((deck) => deck.deck_id)

  let evaluations: EvaluationRow[] = []
  if (deckIds.length > 0) {
    const { data } = await db
      .from('evaluations')
      .select(`
        evaluation_id,
        overall_score,
        pass_fail,
        recommend_vote,
        assignments!inner (
          assignment_id,
          deck_id,
          panel_name
        )
      `)
      .in('assignments.deck_id', deckIds)

    evaluations = (data || []) as EvaluationRow[]
  }

  const evaluationsByDeck = new Map<string, EvaluationRow[]>()
  for (const evaluation of evaluations) {
    const assignment = asSingle(evaluation.assignments)
    const deckId = assignment?.deck_id
    if (!deckId) continue

    const existing = evaluationsByDeck.get(deckId)
    if (existing) {
      existing.push(evaluation)
    } else {
      evaluationsByDeck.set(deckId, [evaluation])
    }
  }

  const deckSummaries: ComparisonDeckSummary[] = decks.map((deck) => {
    const team = asSingle(deck.teams)
    const deckEvaluations = evaluationsByDeck.get(deck.deck_id) || []

    let scoreTotal = 0
    let passVotes = 0
    let failVotes = 0

    for (const evaluation of deckEvaluations) {
      scoreTotal += safeNumber(evaluation.overall_score)
      const vote = evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N')
      if (vote === 'Y') {
        passVotes += 1
      } else {
        failVotes += 1
      }
    }

    const evaluationsCount = deckEvaluations.length
    const averageScore = evaluationsCount > 0
      ? Number((scoreTotal / evaluationsCount).toFixed(2))
      : null

    return {
      deck_id: deck.deck_id,
      team_id: deck.team_id,
      team_name: team?.team_name || 'Unknown Team',
      version: deck.version,
      status: deck.status,
      file_url: deck.file_url,
      created_at: deck.created_at,
      evaluations_count: evaluationsCount,
      average_score: averageScore,
      pass_votes: passVotes,
      fail_votes: failVotes,
      pass_rate: `${passVotes}/${evaluationsCount || 0}`,
      rank: null,
    }
  })

  const rankingPool = [...deckSummaries]
    .filter((row) => row.average_score !== null)
    .sort((a, b) => {
      const passDiff = b.pass_votes - a.pass_votes
      if (passDiff !== 0) return passDiff
      const scoreDiff = safeNumber(b.average_score) - safeNumber(a.average_score)
      if (scoreDiff !== 0) return scoreDiff
      const failDiff = a.fail_votes - b.fail_votes
      if (failDiff !== 0) return failDiff
      return a.team_name.localeCompare(b.team_name)
    })

  rankingPool.forEach((row, index) => {
    row.rank = index + 1
  })

  const rankedById = new Map(rankingPool.map((row) => [row.deck_id, row.rank]))
  const rankedDecks = deckSummaries
    .map((row) => ({
      ...row,
      rank: rankedById.get(row.deck_id) || null,
    }))
    .sort((a, b) => {
      if (a.rank && b.rank) return a.rank - b.rank
      if (a.rank && !b.rank) return -1
      if (!a.rank && b.rank) return 1
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

  const totals = {
    total_decks: rankedDecks.length,
    uploaded: rankedDecks.filter((deck) => deck.status === 'uploaded').length,
    assigned: rankedDecks.filter((deck) => deck.status === 'assigned').length,
    evaluating: rankedDecks.filter((deck) => deck.status === 'evaluating').length,
    completed: rankedDecks.filter((deck) => deck.status === 'completed').length,
    failed: rankedDecks.filter((deck) => deck.status === 'failed').length,
    total_evaluations: evaluations.length,
  }

  return {
    group: {
      ...(group as ComparisonGroupRow),
      track: normalizeComparisonTrack((group as { track?: unknown }).track),
    },
    judges,
    decks: rankedDecks,
    totals,
  }
}
