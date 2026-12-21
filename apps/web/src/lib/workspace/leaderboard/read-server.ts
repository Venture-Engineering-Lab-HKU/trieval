import type { SupabaseClient } from '@supabase/supabase-js'
import type { Leaderboard, LeaderboardDeck, LeaderboardEntry, LeaderboardJudgeScore, LeaderboardReport } from './contracts'
import { buildLeaderboard, isPanelReport } from './rank'

// Reads one team's decks, their completed reports and the judges' scores of
// the reports that rank. Ids are read in chunks so large competitions stay
// under PostgREST's URL limit. Callers check team access first.

const CHUNK = 100

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += CHUNK) out.push(items.slice(index, index + CHUNK))
  return out
}

function rows<T>(result: { data: unknown; error: unknown }, what: string): T[] {
  if (result.error || !Array.isArray(result.data)) throw new Error(`Leaderboard ${what} unavailable`)
  return result.data as T[]
}

export async function readTeamLeaderboard(db: SupabaseClient, cohortId: string): Promise<Leaderboard> {
  const decks = rows<LeaderboardDeck>(await db
    .from('decks')
    .select('deck_id, team_id, status, created_at, teams(team_name, track)')
    .eq('cohort_id', cohortId), 'decks')

  const reports: LeaderboardReport[] = []
  for (const ids of chunks(decks.map((deck) => deck.deck_id))) {
    reports.push(...rows<LeaderboardReport>(await db
      .from('evaluation_reports')
      .select('report_id, deck_id, average_score, pass_count, reviewer_count, criteria_averages, created_at, evaluation_jobs!inner(status, report_contract:model_snapshot->>report_contract_version, report_scale:model_snapshot->>scoring_scale, template_parts:model_snapshot->evaluation_template->parts)')
      .eq('evaluation_jobs.status', 'completed')
      .in('deck_id', ids), 'reports'))
  }

  const judgeScores: LeaderboardJudgeScore[] = []
  for (const ids of chunks(reports.filter(isPanelReport).map((report) => report.report_id))) {
    judgeScores.push(...rows<LeaderboardJudgeScore>(await db
      .from('reviewer_evaluations')
      .select('report_id, overall_score')
      .in('report_id', ids), 'judge scores'))
  }

  // Founders who entered through the submit link (migration 56). Read with the
  // service role only; without the table the leaderboard shows no founders.
  const entries = await db
    .from('competition_entries')
    .select('team_id, founder_name, founder_email')
    .eq('cohort_id', cohortId)
  if (entries.error) console.warn('[leaderboard] founder entries unavailable:', entries.error.message)

  return buildLeaderboard({ decks, reports, judgeScores, entries: entries.error ? [] : (entries.data ?? []) as LeaderboardEntry[] })
}
