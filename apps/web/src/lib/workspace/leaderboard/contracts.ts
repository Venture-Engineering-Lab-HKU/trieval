// Team leaderboard: every startup in a team ranked by the panel score of its
// latest deck. Only Jev question-panel reports rank; others are listed as not
// ranked with the reason.

export const LEADERBOARD_PARTS = [
  { id: 'novelty', label: 'Novelty' },
  { id: 'market', label: 'Market' },
  { id: 'solution', label: 'Solution' },
  { id: 'team', label: 'Team' },
] as const

export type LeaderboardPartId = typeof LEADERBOARD_PARTS[number]['id']

/** A score column: a part of the default panel, or a criterion of the team's template. */
export type LeaderboardPart = { id: string; label: string }

export type LeaderboardRow = {
  rank: number
  tied: boolean
  startupId: string
  startup: string
  track: string | null
  deckId: string
  reportId: string
  panelScore: number
  backers: number
  judges: number
  parts: Record<string, number | null>
  lowestJudge: number | null
  highestJudge: number | null
  scoredAt: string
  /** From the founder submit link, when the startup entered through it. */
  founderName: string | null
  founderEmail: string | null
}

export type NotRankedReason = 'scoring' | 'failed' | 'older-method' | 'not-scored'

export type NotRankedRow = {
  startupId: string
  startup: string
  track: string | null
  deckId: string
  reason: NotRankedReason
  submittedAt: string
  founderName: string | null
  founderEmail: string | null
}

export type Leaderboard = {
  /** The score columns, in order: the four default parts, or the template's criteria. */
  parts: LeaderboardPart[]
  rows: LeaderboardRow[]
  notRanked: NotRankedRow[]
  tracks: string[]
}

// Saved rows the ranking reads (database shapes, already filtered to one team).
export type LeaderboardDeck = {
  deck_id: string
  team_id: string
  status: string | null
  created_at: string
  teams?: { team_name?: string | null; track?: string | null } | Array<{ team_name?: string | null; track?: string | null }> | null
}

/** What the leaderboard reads of a report's job: its report contract, score scale and template parts. */
export type LeaderboardReportJob = {
  report_contract?: string | null
  report_scale?: string | null
  /** A template's criteria (model_snapshot.evaluation_template.parts); the default panel has its four parts. */
  template_parts?: Array<{ id?: unknown; name?: unknown }> | null
}

export type LeaderboardReport = {
  report_id: string
  deck_id: string
  average_score: number | string | null
  pass_count: number | null
  reviewer_count: number | null
  criteria_averages: Record<string, unknown> | null
  created_at: string
  evaluation_jobs?: LeaderboardReportJob | LeaderboardReportJob[] | null
}

export type LeaderboardEntry = {
  team_id: string
  founder_name: string | null
  founder_email: string | null
}

export type LeaderboardJudgeScore = {
  report_id: string
  overall_score: number | string | null
}
