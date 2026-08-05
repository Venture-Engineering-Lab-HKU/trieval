import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  DeckContentType,
  DeckSourceType,
  JudgeAssignmentMode,
  LLMProvider,
  VideoAnalysisStatus,
} from '@/lib/types'
import {
  normalizeComparisonTrack,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/workspace/comparison-track'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'

/** @deprecated - use getPanelName(index) for dynamic N-judge support */
export const COMPARISON_GROUP_PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

/** Generate a panel slot name for any judge index (0-based). */
export function getPanelName(index: number): string {
  return `Panel ${index + 1}`
}

export const COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES = ['fixed', 'flexible', 'all'] as const
export type ComparisonGroupJudgeAssignmentMode = (typeof COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES)[number]

export const COMPARISON_GROUP_STATUSES = ['draft', 'running', 'completed', 'failed'] as const
export type ComparisonGroupStatus = (typeof COMPARISON_GROUP_STATUSES)[number]

export function isAllowedComparisonProvider(value: unknown): value is LLMProvider {
  return isKnownLLMProvider(value)
}

export function normalizeComparisonGroupJudgeAssignmentMode(
  value: unknown
): ComparisonGroupJudgeAssignmentMode {
  if (value === 'flexible') return 'flexible'
  if (value === 'all') return 'all'
  return 'fixed'
}

export function isComparisonGroupJudgeAssignmentMode(
  value: unknown
): value is JudgeAssignmentMode {
  return typeof value === 'string' && COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES.includes(value as JudgeAssignmentMode)
}

export function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] || null) : value
}

export type ComparisonGroupRow = {
  group_id: string
  name: string
  track: ComparisonTrack
  judge_assignment_mode: ComparisonGroupJudgeAssignmentMode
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
  content_type: DeckContentType
  source_type: DeckSourceType
  status: string
  file_url?: string | null
  created_at: string
  evaluations_count: number
  average_score: number | null
  pass_votes: number
  fail_votes: number
  pass_rate: string
  rank: number | null
  video_analysis_status?: VideoAnalysisStatus | null
  video_analysis_summary?: string | null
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
  content_type?: DeckContentType
  source_type?: DeckSourceType
  status: string
  file_url?: string | null
  created_at: string
  teams?: { team_name?: string } | { team_name?: string }[]
}

type VideoAnalysisRow = {
  deck_id: string
  status: VideoAnalysisStatus
  summary?: string | null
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
      content_type,
      source_type,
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
  const evaluationSummaries = await fetchAdminDeckEvaluationSummaries(db, deckIds)

  let evaluations: EvaluationRow[] = []
  let videoAnalyses: VideoAnalysisRow[] = []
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

    const { data: videoAnalysisData } = await db
      .from('video_analyses')
      .select('deck_id, status, summary')
      .in('deck_id', deckIds)

    videoAnalyses = (videoAnalysisData || []) as VideoAnalysisRow[]
  }

  const evaluationsByDeck = new Map<string, EvaluationRow[]>()
  const videoAnalysisByDeck = new Map<string, VideoAnalysisRow>()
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

  for (const analysis of videoAnalyses) {
    videoAnalysisByDeck.set(analysis.deck_id, analysis)
  }

  const deckSummaries: ComparisonDeckSummary[] = decks.map((deck) => {
    const team = asSingle(deck.teams)
    const deckEvaluations = evaluationsByDeck.get(deck.deck_id) || []
    const evaluationSummary = evaluationSummaries.get(deck.deck_id)
    const videoAnalysis = videoAnalysisByDeck.get(deck.deck_id)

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

    const evaluationsCount = evaluationSummary?.evaluation_count ?? deckEvaluations.length
    const averageScore = evaluationSummary
      ? evaluationSummary.average_score
      : evaluationsCount > 0
        ? Number((scoreTotal / evaluationsCount).toFixed(2))
        : null
    const resolvedPassVotes = evaluationSummary?.pass_count ?? passVotes
    const resolvedFailVotes = evaluationSummary
      ? Math.max(evaluationsCount - resolvedPassVotes, 0)
      : failVotes

    return {
      deck_id: deck.deck_id,
      team_id: deck.team_id,
      team_name: team?.team_name || 'Unknown Team',
      version: deck.version,
      content_type: deck.content_type || 'pdf',
      source_type: deck.source_type || 'upload',
      status: deck.status,
      file_url: deck.file_url,
      created_at: deck.created_at,
      evaluations_count: evaluationsCount,
      average_score: averageScore,
      pass_votes: resolvedPassVotes,
      fail_votes: resolvedFailVotes,
      pass_rate: evaluationSummary?.pass_rate || `${resolvedPassVotes}/${evaluationsCount || 0}`,
      rank: null,
      video_analysis_status: videoAnalysis?.status || null,
      video_analysis_summary: videoAnalysis?.summary || null,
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
    total_evaluations: rankedDecks.reduce((sum, deck) => sum + deck.evaluations_count, 0),
  }

  return {
    group: {
      ...(group as ComparisonGroupRow),
      track: normalizeComparisonTrack((group as { track?: unknown }).track),
      judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(
        (group as { judge_assignment_mode?: unknown }).judge_assignment_mode
      ),
    },
    judges,
    decks: rankedDecks,
    totals,
  }
}
