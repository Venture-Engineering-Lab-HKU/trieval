import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Saved-record fixtures only. No database, provider or browser session.
const { buildLeaderboard, rankRows } = loadWebSource('lib/workspace/leaderboard/rank.ts')
const { LeaderboardTable, NotRankedList } = loadWebSource('components/teams/workspace/team-leaderboard.tsx', {
  'next/link': { __esModule: true, default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children) },
})

const PANEL = 'judge-owned-pitch-report-jev-questions-v1'
const SCALE = 'graders-2026-12-18'
const deck = (id, team, patch = {}) => ({ deck_id: id, team_id: team, status: 'completed', created_at: '2026-12-01T10:00:00Z', teams: { team_name: `Startup ${team}`, track: null }, ...patch })
const report = (id, deckId, score, patch = {}) => ({
  report_id: id, deck_id: deckId, average_score: score, pass_count: 6, reviewer_count: 10,
  criteria_averages: { novelty: 8, market: 7, solution: 6.3, team: 7.6 }, created_at: '2026-12-02T10:00:00Z',
  evaluation_jobs: { report_contract: PANEL, report_scale: SCALE }, ...patch,
})

test('ranks startups by panel score, highest first, with judge range and parts', () => {
  const board = buildLeaderboard({
    decks: [deck('d1', 'a'), deck('d2', 'b'), deck('d3', 'c')],
    reports: [report('r1', 'd1', 6.1), report('r2', 'd2', '7.25'), report('r3', 'd3', 5)],
    judgeScores: [{ report_id: 'r2', overall_score: 4.7 }, { report_id: 'r2', overall_score: '7.9' }, { report_id: 'r2', overall_score: 6 }],
  })
  assert.deepEqual(board.rows.map(row => [row.rank, row.startup, row.panelScore]), [[1, 'Startup b', 7.25], [2, 'Startup a', 6.1], [3, 'Startup c', 5]])
  assert.equal(board.rows[0].lowestJudge, 4.7)
  assert.equal(board.rows[0].highestJudge, 7.9)
  assert.deepEqual(board.rows[0].parts, { novelty: 8, market: 7, solution: 6.3, team: 7.6 })
  assert.equal(board.rows[1].lowestJudge, null)
  assert.deepEqual(board.notRanked, [])
})

test('each startup counts once, by its latest deck and that deck\'s latest panel report', () => {
  const board = buildLeaderboard({
    decks: [deck('old', 'a'), deck('new', 'a', { created_at: '2026-12-05T10:00:00Z' })],
    reports: [report('r-old', 'old', 9), report('r1', 'new', 5), report('r2', 'new', 6, { created_at: '2026-12-06T10:00:00Z' })],
    judgeScores: [],
  })
  assert.deepEqual(board.rows.map(row => [row.deckId, row.reportId, row.panelScore]), [['new', 'r2', 6]])
})

test('equal scores share a rank; more backers list first', () => {
  const rows = rankRows([
    { startup: 'A', deckId: 'a', panelScore: 6.5, backers: 4, judges: 10 },
    { startup: 'B', deckId: 'b', panelScore: 6.5, backers: 7, judges: 10 },
    { startup: 'C', deckId: 'c', panelScore: 6.0, backers: 9, judges: 10 },
  ])
  assert.deepEqual(rows.map(row => [row.startup, row.rank, row.tied]), [['B', 1, true], ['A', 1, true], ['C', 3, false]])
})

test('startups without a panel score are listed with the reason, not ranked', () => {
  const board = buildLeaderboard({
    decks: [
      deck('d1', 'scoring', { status: 'evaluating' }),
      deck('d2', 'failed', { status: 'failed' }),
      deck('d3', 'older'),
      deck('d4', 'none', { status: 'uploaded' }),
      deck('d5', 'bad'),
      deck('d6', 'old scale'),
    ],
    reports: [
      report('r3', 'd3', 3.4, { evaluation_jobs: { report_contract: 'judge-owned-pitch-report-v5' } }),
      report('r5', 'd5', 80),
      // A Jev report from before the scale was fitted to the graders needs scoring again.
      report('r6', 'd6', 5.1, { evaluation_jobs: { report_contract: PANEL, report_scale: null } }),
    ],
    judgeScores: [],
  })
  assert.deepEqual(board.rows, [])
  assert.deepEqual(board.notRanked.map(row => [row.startup, row.reason]), [
    ['Startup scoring', 'scoring'], ['Startup failed', 'failed'], ['Startup bad', 'older-method'], ['Startup old scale', 'older-method'], ['Startup older', 'older-method'], ['Startup none', 'not-scored'],
  ])
})

test('tracks are collected and ranking within a track restarts at 1', () => {
  const board = buildLeaderboard({
    decks: [deck('d1', 'a', { teams: { team_name: 'A', track: 'Health' } }), deck('d2', 'b', { teams: [{ team_name: 'B', track: 'Climate' }] }), deck('d3', 'c', { teams: { team_name: 'C', track: 'Health' } })],
    reports: [report('r1', 'd1', 5), report('r2', 'd2', 8), report('r3', 'd3', 6)],
    judgeScores: [],
  })
  assert.deepEqual(board.tracks, ['Climate', 'Health'])
  assert.deepEqual(rankRows(board.rows.filter(row => row.track === 'Health')).map(row => [row.startup, row.rank]), [['C', 1], ['A', 2]])
})

test('table shows rank, score, backers, parts, judge range and links each row to its report', () => {
  const [row] = buildLeaderboard({ decks: [deck('d1', 'a')], reports: [report('r1', 'd1', 6.81)], judgeScores: [{ report_id: 'r1', overall_score: 4.7 }, { report_id: 'r1', overall_score: 7.9 }] }).rows
  const html = renderToStaticMarkup(React.createElement(LeaderboardTable, { cohortId: 'team-1', rows: [row] }))
  assert.match(html, />6\.8</)
  assert.match(html, />6 of 10</); assert.match(html, /aria-label="6 of 10 judges would back [^"]+"/)
  assert.match(html, /href="\/user\/teams\/team-1\/submissions\/d1"/)
  for (const label of ['Novelty', 'Market', 'Solution', 'Team', 'Judges who would back it']) assert.match(html, new RegExp(`>${label}<`))
})

test('not-ranked list names the reason and hides when empty', () => {
  assert.equal(renderToStaticMarkup(React.createElement(NotRankedList, { cohortId: 'team-1', rows: [] })), '')
  const html = renderToStaticMarkup(React.createElement(NotRankedList, { cohortId: 'team-1', rows: [{ startupId: 's', startup: 'Nimbus', track: null, deckId: 'd9', reason: 'older-method', submittedAt: '' }] }))
  assert.match(html, /Not ranked yet <span[^>]*>1<\/span>/)
  assert.match(html, /Scored with an older method\. Score it again to rank it\./); assert.match(html, />Open to score again</)
  assert.match(html, /href="\/user\/teams\/team-1\/submissions\/d9"/)
})

const shortlist = loadWebSource('lib/workspace/leaderboard/shortlist.ts')

test('shortlist size reads from the address and keeps ties across the line', () => {
  assert.equal(shortlist.readShortlistSize('10'), 10)
  for (const bad of [null, '', '0', '-3', '2.5', 'ten']) assert.equal(shortlist.readShortlistSize(bad), 0)
  assert.equal(shortlist.readShortlistSize('9999'), 500)
  const rows = rankRows([
    { startup: 'A', deckId: 'a', panelScore: 7, backers: 7, judges: 10 },
    { startup: 'B', deckId: 'b', panelScore: 6.5, backers: 5, judges: 10 },
    { startup: 'C', deckId: 'c', panelScore: 6.5, backers: 4, judges: 10 },
    { startup: 'D', deckId: 'd', panelScore: 6, backers: 2, judges: 10 },
  ])
  assert.deepEqual(rows.filter(row => shortlist.isShortlisted(row, 2)).map(row => row.startup), ['A', 'B', 'C'])
  assert.deepEqual(rows.filter(row => shortlist.isShortlisted(row, 0)), [])
})

test('the table marks the shortlist and draws one line under it', () => {
  const board = buildLeaderboard({ decks: ['a', 'b', 'c'].map((id, i) => deck(`d${i}`, id)), reports: [report('r0', 'd0', 7), report('r1', 'd1', 6), report('r2', 'd2', 5)], judgeScores: [] })
  const html = renderToStaticMarkup(React.createElement(LeaderboardTable, { cohortId: 'team-1', rows: board.rows, shortlistSize: 2 }))
  assert.equal((html.match(/\(shortlisted\)/g) || []).length, 2)
  assert.equal((html.match(/The green line is the shortlist: the top 2 are in\./g) || []).length, 1)
  // The lime line sits under the last shortlisted row and nowhere else.
  const rows = [...html.matchAll(/<tr\b[^>]*>.*?<\/tr>/gs)].map(match => match[0]).filter(row => /Startup [abc]/.test(row))
  assert.deepEqual(rows.map(row => row.includes('border-b-2 border-primary')), [false, true, false])
  const none = renderToStaticMarkup(React.createElement(LeaderboardTable, { cohortId: 'team-1', rows: board.rows }))
  assert.doesNotMatch(none, /green line|shortlisted|border-b-2/)
  // No line when everyone is on the shortlist.
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(LeaderboardTable, { cohortId: 'team-1', rows: board.rows, shortlistSize: 5 })), /green line|border-b-2/)
})

test('CSV lists ranked startups with the shortlist mark and founder contact, then the not-ranked ones', () => {
  const board = buildLeaderboard({
    decks: [deck('d1', 'a'), deck('d2', 'b'), deck('d3', 'c', { status: 'failed' })],
    reports: [report('r1', 'd1', 7.256), report('r2', 'd2', 6)],
    judgeScores: [{ report_id: 'r1', overall_score: 5.5 }, { report_id: 'r1', overall_score: 8.2 }],
    entries: [{ team_id: 'a', founder_name: 'Ana', founder_email: 'ana@x.io' }, { team_id: 'c', founder_name: '=HYPERLINK("x")', founder_email: 'c@x.io' }],
  })
  const lines = shortlist.leaderboardCsv(board.rows, board.notRanked, 1).split('\n')
  assert.equal(lines[0], 'Rank,Shortlisted,Startup,Track,Panel score,Judges who would back it,Judges,Novelty,Market,Solution,Team,Lowest judge,Highest judge,Status,Founder,Email,Deck id')
  assert.equal(lines[1], '"1","Y","Startup a","","7.26","6","10","8","7","6.3","7.6","5.5","8.2","Ranked","Ana","ana@x.io","d1"')
  assert.match(lines[2], /^"2","N","Startup b"/)
  assert.match(lines[3], /^"","N","Startup c",.*"Failed","'=HYPERLINK\(""x""\)","c@x.io","d3"$/)
  assert.equal(lines.length, 4)
})
