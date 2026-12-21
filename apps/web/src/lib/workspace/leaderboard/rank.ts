import { QUESTION_PANEL_REPORT_VERSION } from '@/lib/evaluation-agent/question-panel/contract'
import { PITCH_DECK_SCORING_CONFIG } from '@/lib/evaluation-agent/scoring-config'
import {
  LEADERBOARD_PARTS,
  type Leaderboard,
  type LeaderboardDeck,
  type LeaderboardEntry,
  type LeaderboardJudgeScore,
  type LeaderboardPart,
  type LeaderboardReport,
  type LeaderboardRow,
  type NotRankedReason,
  type NotRankedRow,
} from './contracts'

// Pure ranking over saved rows. Each startup counts once, by its latest deck.
// A deck ranks by the panel score of its latest Jev question-panel report on
// the current score scale; reports of other methods or scales do not rank.

const SCALE_VERSION = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.scaleVersion

function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] ?? null : value
}

function score(value: unknown): number | null {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 && number <= 10 ? number : null
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function newestFirst<T extends { created_at: string }>(left: T, right: T) {
  return Date.parse(right.created_at) - Date.parse(left.created_at)
}

/** A Jev question-panel report on the current score scale. Older ones need scoring again. */
export function isPanelReport(report: LeaderboardReport): boolean {
  const job = one(report.evaluation_jobs)
  return job?.report_contract === QUESTION_PANEL_REPORT_VERSION && job.report_scale === SCALE_VERSION
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** The score columns of a ranked report: the template's criteria, or the four default parts. */
export function reportParts(report: LeaderboardReport): LeaderboardPart[] {
  const saved = one(report.evaluation_jobs)?.template_parts
  const parts = Array.isArray(saved)
    ? saved.flatMap((part) => typeof part?.id === 'string' && part.id
      ? [{ id: part.id, label: typeof part.name === 'string' && part.name.trim() ? part.name.trim() : part.id }]
      : [])
    : []
  return parts.length ? parts : LEADERBOARD_PARTS.map((part) => ({ ...part }))
}

/** Ranks rows by panel score (ties share a rank), then backers, then name. */
export function rankRows<T extends Omit<LeaderboardRow, 'rank' | 'tied'>>(rows: T[]): Array<T & { rank: number; tied: boolean }> {
  const sorted = [...rows].sort((left, right) =>
    round2(right.panelScore) - round2(left.panelScore)
    || right.backers / Math.max(right.judges, 1) - left.backers / Math.max(left.judges, 1)
    || left.startup.localeCompare(right.startup)
    || left.deckId.localeCompare(right.deckId))
  return sorted.map((row) => {
    const value = round2(row.panelScore)
    const above = sorted.filter((other) => round2(other.panelScore) > value).length
    const same = sorted.filter((other) => round2(other.panelScore) === value).length
    return { ...row, rank: above + 1, tied: same > 1 }
  })
}

function reason(deck: LeaderboardDeck, hasReport: boolean): NotRankedReason {
  if (deck.status === 'evaluating') return 'scoring'
  if (deck.status === 'failed') return 'failed'
  return hasReport ? 'older-method' : 'not-scored'
}

export function buildLeaderboard(input: {
  decks: LeaderboardDeck[]
  reports: LeaderboardReport[]
  judgeScores: LeaderboardJudgeScore[]
  entries?: LeaderboardEntry[]
}): Leaderboard {
  const founders = new Map((input.entries ?? []).map((entry) => [entry.team_id, entry]))
  const latestDeck = new Map<string, LeaderboardDeck>()
  for (const deck of [...input.decks].sort(newestFirst)) {
    if (!latestDeck.has(deck.team_id)) latestDeck.set(deck.team_id, deck)
  }

  const reportsByDeck = new Map<string, LeaderboardReport[]>()
  for (const report of [...input.reports].sort(newestFirst)) {
    reportsByDeck.set(report.deck_id, [...(reportsByDeck.get(report.deck_id) ?? []), report])
  }

  const judgeScores = new Map<string, number[]>()
  for (const row of input.judgeScores) {
    const value = score(row.overall_score)
    if (value !== null) judgeScores.set(row.report_id, [...(judgeScores.get(row.report_id) ?? []), value])
  }

  const ranked: Array<Omit<LeaderboardRow, 'rank' | 'tied'>> = []
  // Columns in order of first appearance, newest report first, so a team that
  // changed template shows its current criteria first.
  const columns = new Map<string, LeaderboardPart>()
  const notRanked: NotRankedRow[] = []
  const tracks = new Set<string>()

  for (const deck of latestDeck.values()) {
    const team = one(deck.teams)
    const startup = team?.team_name?.trim() || 'Unnamed startup'
    const track = team?.track?.trim() || null
    if (track) tracks.add(track)
    const founder = founders.get(deck.team_id)
    const founderName = founder?.founder_name?.trim() || null
    const founderEmail = founder?.founder_email?.trim() || null
    const reports = reportsByDeck.get(deck.deck_id) ?? []
    const panel = reports.find(isPanelReport)
    const panelScore = panel ? score(panel.average_score) : null
    const judges = panel ? count(panel.reviewer_count) : null
    const backers = panel ? count(panel.pass_count) : null

    if (!panel || panelScore === null || !judges || backers === null || backers > judges) {
      notRanked.push({ startupId: deck.team_id, startup, track, deckId: deck.deck_id, reason: reason(deck, reports.length > 0), submittedAt: deck.created_at, founderName, founderEmail })
      continue
    }

    const scores = judgeScores.get(panel.report_id) ?? []
    const reportColumns = reportParts(panel)
    for (const part of reportColumns) if (!columns.has(part.id)) columns.set(part.id, part)
    const parts = Object.fromEntries(reportColumns.map(({ id }) => [id, score(panel.criteria_averages?.[id])])) as LeaderboardRow['parts']
    ranked.push({
      startupId: deck.team_id,
      startup,
      track,
      deckId: deck.deck_id,
      reportId: panel.report_id,
      panelScore,
      backers,
      judges,
      parts,
      lowestJudge: scores.length ? Math.min(...scores) : null,
      highestJudge: scores.length ? Math.max(...scores) : null,
      scoredAt: panel.created_at,
      founderName,
      founderEmail,
    })
  }

  const order: Record<NotRankedReason, number> = { scoring: 0, failed: 1, 'older-method': 2, 'not-scored': 3 }
  return {
    parts: columns.size ? [...columns.values()] : LEADERBOARD_PARTS.map((part) => ({ ...part })),
    rows: rankRows(ranked),
    notRanked: notRanked.sort((left, right) => order[left.reason] - order[right.reason] || left.startup.localeCompare(right.startup)),
    tracks: [...tracks].sort((left, right) => left.localeCompare(right)),
  }
}
