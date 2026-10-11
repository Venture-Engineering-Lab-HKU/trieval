import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'
import type { DeckWithTeamAndScore, ShortlistResponse } from './directory-contracts'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string'
const optionalText = (value: unknown) => value == null || text(value)
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
const optionalNumber = (value: unknown) => value == null || number(value)

// Checks only the fields consumed by directory grouping/filtering/display.
// Legacy status/version strings and missing joins retain their display fallbacks.
function validDeck(value: unknown): value is DeckWithTeamAndScore {
  if (!record(value)) return false
  return text(value.deck_id) && text(value.status) && text(value.created_at) &&
    ['team_id', 'cohort_id', 'branch_name', 'branch_created_from_deck_id', 'requested_evaluation_mode']
      .every(key => optionalText(value[key])) &&
    ['branch_order', 'average_score', 'scale_max'].every(key => optionalNumber(value[key])) &&
    (value.teams == null || (record(value.teams) && optionalText(value.teams.team_name))) &&
    (value.cohorts == null || (record(value.cohorts) && optionalText(value.cohorts.name)))
}

export async function readAdminSubmissionDirectory(db: SupabaseClient, cohortId: string | null): Promise<DeckWithTeamAndScore[]> {
  let decksQuery = db
    .from('decks')
    .select(`
      deck_id,
      team_id,
      cohort_id,
      version,
      branch_name,
      branch_created_from_deck_id,
      branch_order,
      status,
      requested_evaluation_mode,
      content_type,
      source_type,
      file_url,
      created_at,
      teams (
        team_name
      ),
      cohorts (
        name
      )
    `)
    .order('created_at', { ascending: false })

  if (cohortId) {
    decksQuery = decksQuery.eq('cohort_id', cohortId)
  }

  const { data: decksData, error: decksError } = await decksQuery

  if (decksError) throw new Error('Failed to fetch submissions')

  const scoreSummaries = await fetchAdminDeckEvaluationSummaries(
    db,
    (decksData || []).map((deck) => deck.deck_id)
  )

  const decksWithScores = (decksData || []).map((deck) => {
    const summary = scoreSummaries.get(deck.deck_id)
    return {
      ...deck,
      teams: Array.isArray(deck.teams) ? deck.teams[0] : deck.teams,
      cohorts: Array.isArray(deck.cohorts) ? deck.cohorts[0] : deck.cohorts,
      file_url: deck.file_url,
      average_score: summary?.average_score,
      pass_rate: summary?.pass_rate,
      scale_max: summary?.scale_max,
    } as DeckWithTeamAndScore
  })

  if (!decksWithScores.every(validDeck) || (cohortId && decksWithScores.some(deck => deck.cohort_id !== cohortId))) {
    throw new Error('Invalid submission directory')
  }
  return decksWithScores
}

export async function readShortlistDirectory(
  request: (url: string) => Promise<Response>,
  quotaInput: string,
  trackInput: string
): Promise<ShortlistResponse> {
  const quota = Math.max(1, Number(quotaInput) || 30)
  const params = new URLSearchParams({ quota: String(quota) })
  if (trackInput.trim()) params.set('track', trackInput.trim())
  const response = await request(`/api/shortlist?${params.toString()}`)
  if (!response.ok) throw new Error('Failed to load shortlist')
  const payload: unknown = await response.json()
  if (!record(payload) || !number(payload.quota) || !optionalText(payload.track) ||
    !record(payload.totals) ||
    !['applications', 'tier1', 'tier2', 'tier3', 'selected'].every(key => number((payload.totals as Record<string, unknown>)[key])) ||
    !Array.isArray(payload.rows) || !payload.rows.every(row =>
      record(row) && ['team_id', 'team_name', 'track', 'deck_id'].every(key => text(row[key])) &&
      (row.deck_version === 'before' || row.deck_version === 'after') &&
      ['yes_votes', 'no_votes', 'total_votes', 'average_score', 'evaluations_count'].every(key => number(row[key])) &&
      [0, 1, 2, 3].includes(row.tier as number) && typeof row.selected === 'boolean' &&
      (row.rank === null || number(row.rank))
    )) throw new Error('Invalid shortlist directory')
  // Validation is not ranking, quota policy, reconciliation or authorization.
  return payload as ShortlistResponse
}
