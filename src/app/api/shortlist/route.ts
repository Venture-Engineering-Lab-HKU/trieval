import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

type DeckWithTeam = {
  deck_id: string
  team_id: string
  version: 'before' | 'after'
  created_at: string
  teams?: {
    team_id?: string
    team_name?: string
    track?: string
  } | Array<{
    team_id?: string
    team_name?: string
    track?: string
  }>
}

type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  assignments?: {
    assignment_id?: string
    deck_id?: string
    panel_name?: string
  } | Array<{
    assignment_id?: string
    deck_id?: string
    panel_name?: string
  }>
}

type ShortlistRow = {
  team_id: string
  team_name: string
  track: string
  deck_id: string
  deck_version: 'before' | 'after'
  yes_votes: number
  no_votes: number
  total_votes: number
  average_score: number
  evaluations_count: number
  tier: 0 | 1 | 2 | 3
  selected: boolean
  rank: number | null
}

const EVALUATION_FETCH_CHUNK_SIZE = 40
const EVALUATION_FETCH_RETRY_CHUNK_SIZE = 10

function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] || null) : value
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize))
  }
  return chunks
}

function chooseDeckForTeam(decks: DeckWithTeam[]): DeckWithTeam {
  const sorted = [...decks].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  const latestBefore = sorted.find((deck) => deck.version === 'before')
  return latestBefore || sorted[0]
}

function buildSelection(rows: ShortlistRow[], quota: number): ShortlistRow[] {
  const tier1 = rows
    .filter((row) => row.tier === 1)
    .sort((a, b) => b.average_score - a.average_score || a.team_name.localeCompare(b.team_name))
  const tier2 = rows
    .filter((row) => row.tier === 2)
    .sort((a, b) => b.average_score - a.average_score || a.team_name.localeCompare(b.team_name))
  const tier3 = rows
    .filter((row) => row.tier === 3)
    .sort((a, b) => b.average_score - a.average_score || a.team_name.localeCompare(b.team_name))

  let selected: ShortlistRow[] = []
  if (tier1.length >= quota) {
    selected = tier1.slice(0, quota)
  } else if (tier1.length + tier2.length >= quota) {
    selected = [...tier1, ...tier2.slice(0, quota - tier1.length)]
  } else {
    const remaining = quota - tier1.length - tier2.length
    selected = [...tier1, ...tier2, ...tier3.slice(0, remaining)]
  }

  const selectedMap = new Map(selected.map((row, index) => [row.deck_id, index + 1]))

  return rows
    .map((row) => ({
      ...row,
      selected: selectedMap.has(row.deck_id),
      rank: selectedMap.get(row.deck_id) || null,
    }))
    .sort((a, b) => {
      if (a.selected && !b.selected) return -1
      if (!a.selected && b.selected) return 1
      if (a.rank && b.rank) return a.rank - b.rank
      if (a.tier !== b.tier) return a.tier === 0 ? 1 : b.tier === 0 ? -1 : a.tier - b.tier
      return b.average_score - a.average_score
    })
}

async function fetchCompletedDecks(db: SupabaseClient): Promise<DeckWithTeam[]> {
  const commonSelect = `
    deck_id,
    team_id,
    version,
    created_at,
    teams (
      team_id,
      team_name,
      track
    )
  `

  const { data: withTrack, error: withTrackError } = await db
    .from('decks')
    .select(commonSelect)
    .eq('status', 'completed')

  if (!withTrackError && withTrack) {
    return withTrack as DeckWithTeam[]
  }

  const fallbackSelect = `
    deck_id,
    team_id,
    version,
    created_at,
    teams (
      team_id,
      team_name
    )
  `
  const { data: fallback, error: fallbackError } = await db
    .from('decks')
    .select(fallbackSelect)
    .eq('status', 'completed')

  if (fallbackError || !fallback) {
    throw fallbackError || new Error('Failed to fetch completed decks')
  }

  return fallback as DeckWithTeam[]
}

async function fetchEvaluationsChunk(db: SupabaseClient, deckIdsChunk: string[]): Promise<EvaluationRow[]> {
  try {
    const withVoteAndPanel = await db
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
      .in('assignments.deck_id', deckIdsChunk)

    if (!withVoteAndPanel.error && withVoteAndPanel.data) {
      return withVoteAndPanel.data as EvaluationRow[]
    }
  } catch (error) {
    console.warn('[shortlist] primary evaluation fetch failed, trying fallback select', {
      chunkSize: deckIdsChunk.length,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  const fallback = await db
    .from('evaluations')
    .select(`
      evaluation_id,
      overall_score,
      pass_fail,
      assignments!inner (
        assignment_id,
        deck_id
      )
    `)
    .in('assignments.deck_id', deckIdsChunk)

  if (fallback.error || !fallback.data) {
    throw fallback.error || new Error('Failed to fetch evaluations')
  }

  return fallback.data as EvaluationRow[]
}

async function fetchEvaluations(db: SupabaseClient, deckIds: string[]): Promise<EvaluationRow[]> {
  const uniqueDeckIds = Array.from(new Set(deckIds))
  const chunkSizes = [EVALUATION_FETCH_CHUNK_SIZE, EVALUATION_FETCH_RETRY_CHUNK_SIZE]
  let lastError: unknown = null

  for (const chunkSize of chunkSizes) {
    try {
      const chunks = chunkArray(uniqueDeckIds, chunkSize)
      const allRows: EvaluationRow[] = []

      for (const chunk of chunks) {
        const chunkRows = await fetchEvaluationsChunk(db, chunk)
        allRows.push(...chunkRows)
      }

      return allRows
    } catch (error) {
      lastError = error
      console.warn(`[shortlist] fetch failed with chunk size ${chunkSize}`, error)
    }
  }

  throw lastError || new Error('Failed to fetch evaluations')
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const searchParams = request.nextUrl.searchParams
    const quota = Math.max(1, Number(searchParams.get('quota') || 30))
    const trackFilter = searchParams.get('track')?.trim() || null

    const decks = await fetchCompletedDecks(db)
    if (!decks.length) {
      return NextResponse.json({
        quota,
        rows: [],
        totals: {
          applications: 0,
          tier1: 0,
          tier2: 0,
          tier3: 0,
          selected: 0,
        },
      })
    }

    const decksByTeam = decks.reduce((acc, deck) => {
      const key = deck.team_id
      if (!acc[key]) acc[key] = []
      acc[key].push(deck)
      return acc
    }, {} as Record<string, DeckWithTeam[]>)

    const chosenDecks = Object.values(decksByTeam).map(chooseDeckForTeam)
    const filteredDecks = trackFilter
      ? chosenDecks.filter((deck) => {
          const team = asSingle(deck.teams)
          return (team?.track || 'General') === trackFilter
        })
      : chosenDecks

    const deckIds = filteredDecks.map((deck) => deck.deck_id)
    if (!deckIds.length) {
      return NextResponse.json({
        quota,
        track: trackFilter,
        rows: [],
        totals: {
          applications: 0,
          tier1: 0,
          tier2: 0,
          tier3: 0,
          selected: 0,
        },
      })
    }

    const evaluations = await fetchEvaluations(db, deckIds)

    const rows: ShortlistRow[] = filteredDecks.map((deck) => {
      const team = asSingle(deck.teams)
      const deckEvaluations = evaluations.filter((evaluation) => {
        const assignment = asSingle(evaluation.assignments)
        return assignment?.deck_id === deck.deck_id
      })

      const voteByPanel = new Map<string, 'Y' | 'N'>()
      let scoreSum = 0

      deckEvaluations.forEach((evaluation) => {
        const assignment = asSingle(evaluation.assignments)
        const panelKey = assignment?.panel_name || assignment?.assignment_id || evaluation.evaluation_id
        const vote = evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N')
        scoreSum += Number(evaluation.overall_score) || 0

        const existingVote = voteByPanel.get(panelKey)
        if (!existingVote || (existingVote === 'N' && vote === 'Y')) {
          voteByPanel.set(panelKey, vote)
        }
      })

      const yesVotesRaw = Array.from(voteByPanel.values()).filter((vote) => vote === 'Y').length
      const noVotesRaw = Array.from(voteByPanel.values()).filter((vote) => vote === 'N').length
      const yesVotes = Math.min(3, yesVotesRaw)
      const noVotes = Math.min(3, noVotesRaw)
      const totalVotes = Math.min(3, voteByPanel.size)
      const averageScore = deckEvaluations.length
        ? Number((scoreSum / deckEvaluations.length).toFixed(2))
        : 0

      const tier: 0 | 1 | 2 | 3 =
        yesVotes >= 3 ? 1 :
        yesVotes === 2 ? 2 :
        yesVotes === 1 ? 3 : 0

      return {
        team_id: deck.team_id,
        team_name: team?.team_name || 'Unknown Team',
        track: team?.track || 'General',
        deck_id: deck.deck_id,
        deck_version: deck.version,
        yes_votes: yesVotes,
        no_votes: noVotes,
        total_votes: totalVotes,
        average_score: averageScore,
        evaluations_count: deckEvaluations.length,
        tier,
        selected: false,
        rank: null,
      }
    })

    const rankedRows = buildSelection(rows, quota)

    return NextResponse.json({
      quota,
      track: trackFilter,
      rows: rankedRows,
      totals: {
        applications: rankedRows.length,
        tier1: rankedRows.filter((row) => row.tier === 1).length,
        tier2: rankedRows.filter((row) => row.tier === 2).length,
        tier3: rankedRows.filter((row) => row.tier === 3).length,
        selected: rankedRows.filter((row) => row.selected).length,
      },
      rule_summary: [
        'Tier 1 (3Y) is selected first.',
        'Tier 2 (2Y) fills remaining quota by overall score.',
        'If quota still remains, Tier 3 (1Y) fills remaining slots by overall score.',
      ],
    })
  } catch (error) {
    console.error('Shortlist generation failed:', error)
    return NextResponse.json({ error: 'Failed to generate shortlist' }, { status: 500 })
  }
}
