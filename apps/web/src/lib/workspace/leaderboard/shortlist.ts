import { csvTable } from '@/lib/exports/csv'
import { LEADERBOARD_PARTS, type LeaderboardPart, type LeaderboardRow, type NotRankedReason, type NotRankedRow } from './contracts'

// The shortlist is the top N of the ranking: every row ranked N or better, so
// a tie across the line keeps both startups in. N lives in the page address.

export const SHORTLIST_MAX = 500

export function readShortlistSize(value: string | null | undefined): number {
  const size = Number(value)
  return Number.isInteger(size) && size > 0 ? Math.min(size, SHORTLIST_MAX) : 0
}

export function isShortlisted(row: Pick<LeaderboardRow, 'rank'>, size: number) {
  return size > 0 && row.rank <= size
}

const REASON: Record<NotRankedReason, string> = { scoring: 'Scoring', failed: 'Failed', 'older-method': 'Old method', 'not-scored': 'Not scored' }
const score = (value: number | null) => value === null ? '' : Number(value.toFixed(2))

/** Every startup: ranked rows first (with the shortlist mark), then the not-ranked ones. */
export function leaderboardCsv(rows: LeaderboardRow[], notRanked: NotRankedRow[], size: number, parts: readonly LeaderboardPart[] = LEADERBOARD_PARTS): string {
  const headers = ['Rank', 'Shortlisted', 'Startup', 'Track', 'Panel score', 'Judges who would back it', 'Judges',
    ...parts.map((part) => part.label), 'Lowest judge', 'Highest judge', 'Status', 'Founder', 'Email', 'Deck id']
  return csvTable(headers, [
    ...rows.map((row) => [
      row.tied ? `=${row.rank}` : row.rank, isShortlisted(row, size) ? 'Y' : 'N', row.startup, row.track ?? '', score(row.panelScore), row.backers, row.judges,
      ...parts.map((part) => score(row.parts[part.id] ?? null)), score(row.lowestJudge), score(row.highestJudge), 'Ranked',
      row.founderName ?? '', row.founderEmail ?? '', row.deckId,
    ]),
    ...notRanked.map((row) => [
      '', 'N', row.startup, row.track ?? '', '', '', '', ...parts.map(() => ''), '', '', REASON[row.reason],
      row.founderName ?? '', row.founderEmail ?? '', row.deckId,
    ]),
  ])
}
