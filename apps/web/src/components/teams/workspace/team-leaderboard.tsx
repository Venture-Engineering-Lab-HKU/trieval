'use client'

import Link from 'next/link'
import { Fragment } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PITCH_DECK_SCORING_CONFIG } from '@/lib/evaluation-agent/scoring-config'
import { LEADERBOARD_PARTS, type LeaderboardPart, type LeaderboardRow, type NotRankedReason, type NotRankedRow } from '@/lib/workspace/leaderboard/contracts'
import { isShortlisted } from '@/lib/workspace/leaderboard/shortlist'
import { Panel, StatePill } from './team-workspace-ui'

// One table: every ranked startup with its panel score, how many judges would
// back it, the four part scores and the judges' lowest and highest score.
// Startups whose latest deck has no panel score are listed below with why.

const BACK_IT = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.backItScore

const one = (value: number | null) => value === null ? '–' : value.toFixed(1)

function ScoreRing({ score }: { score: number }) {
  const radius = 15
  const circumference = 2 * Math.PI * radius
  const filled = (Math.min(Math.max(score, 0), 10) / 10) * circumference
  return (
    <span role="img" aria-label={`Panel score ${score.toFixed(2)} out of 10`} className="relative inline-grid size-11 shrink-0 place-items-center">
      <svg viewBox="0 0 36 36" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
        <circle cx="18" cy="18" r={radius} fill="none" strokeWidth="3.5" className="stroke-muted" />
        <circle cx="18" cy="18" r={radius} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`} className="stroke-primary" />
      </svg>
      <span aria-hidden="true" className="relative text-sm font-black tabular-nums">{score.toFixed(1)}</span>
    </span>
  )
}

function Backers({ backers, judges }: { backers: number; judges: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="flex gap-0.5">
        {Array.from({ length: judges }, (_, index) => (
          <span key={index} className={cn('h-3 w-1.5 rounded-full', index < backers ? 'bg-primary' : 'bg-muted')} />
        ))}
      </span>
      <span className="text-sm font-bold tabular-nums">{backers}/{judges}</span>
    </span>
  )
}

function PartScore({ value }: { value: number | null }) {
  return (
    <span className={cn('inline-block min-w-10 rounded-full px-2 py-0.5 text-center text-sm font-bold tabular-nums', value !== null && value >= BACK_IT ? 'bg-primary text-primary-foreground' : 'text-foreground')}>
      {one(value)}
    </span>
  )
}

const REASONS: Record<NotRankedReason, { label: string; tone: 'neutral' | 'warn' }> = {
  scoring: { label: 'Scoring now', tone: 'neutral' },
  failed: { label: 'Scoring failed: open to retry', tone: 'warn' },
  'older-method': { label: 'Older scoring: re-evaluate to rank', tone: 'neutral' },
  'not-scored': { label: 'Not scored yet', tone: 'neutral' },
}

const cell = 'px-3 py-2.5 align-middle'
const head = 'px-3 py-2 text-left text-[0.6875rem] font-bold uppercase tracking-wide text-muted-foreground'

export function LeaderboardTable({ cohortId, rows, shortlistSize = 0, parts = LEADERBOARD_PARTS }: { cohortId: string; rows: LeaderboardRow[]; shortlistSize?: number; parts?: readonly LeaderboardPart[] }) {
  const shortlisted = rows.filter((row) => isShortlisted(row, shortlistSize)).length
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[52rem] border-collapse text-sm">
        <caption className="sr-only">Startups ranked by panel score</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={cn(head, 'w-12')}>#</th>
            <th scope="col" className={head}>Startup</th>
            <th scope="col" className={head}>Score</th>
            <th scope="col" className={head}>Would back</th>
            {parts.map((part) => <th key={part.id} scope="col" className={cn(head, 'text-center')}>{part.label}</th>)}
            <th scope="col" className={head}>Judges</th>
            <th scope="col" className={cn(head, 'w-10')}><span className="sr-only">Report</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <Fragment key={row.deckId}>
            <tr className={cn('border-b border-border last:border-0 hover:bg-muted/40', isShortlisted(row, shortlistSize) && 'bg-success-surface/60')}>
              <td className={cn(cell, 'text-base font-black tabular-nums')}>
                {row.tied ? `=${row.rank}` : row.rank}
                {isShortlisted(row, shortlistSize) ? <span className="sr-only"> (shortlisted)</span> : null}
              </td>
              <th scope="row" className={cn(cell, 'text-left font-bold')}>
                <span className="block break-words">{row.startup}</span>
                {row.track ? <span className="block text-xs font-semibold text-muted-foreground">{row.track}</span> : null}
              </th>
              <td className={cell}><ScoreRing score={row.panelScore} /></td>
              <td className={cell}><Backers backers={row.backers} judges={row.judges} /></td>
              {parts.map((part) => <td key={part.id} className={cn(cell, 'text-center')}><PartScore value={row.parts[part.id] ?? null} /></td>)}
              <td className={cn(cell, 'whitespace-nowrap text-sm font-semibold tabular-nums text-muted-foreground')}>
                {row.lowestJudge !== null && row.highestJudge !== null ? `${one(row.lowestJudge)}–${one(row.highestJudge)}` : '–'}
              </td>
              <td className={cell}>
                <Link href={`/user/teams/${cohortId}/submissions/${row.deckId}`} className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground" aria-label={`Open ${row.startup}'s report`}>
                  <ArrowUpRight className="size-4" />
                </Link>
              </td>
            </tr>
            {shortlisted > 0 && index === shortlisted - 1 && index < rows.length - 1 ? (
              <tr aria-hidden="true">
                <td colSpan={parts.length + 6} className="p-0">
                  <div className="flex items-center gap-2 py-1 text-[0.6875rem] font-bold uppercase tracking-wide text-success">
                    <span className="h-0.5 flex-1 bg-primary" />Shortlist line · top {shortlisted}<span className="h-0.5 flex-1 bg-primary" />
                  </div>
                </td>
              </tr>
            ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function NotRankedList({ cohortId, rows }: { cohortId: string; rows: NotRankedRow[] }) {
  if (!rows.length) return null
  return (
    <Panel title={`Not ranked yet (${rows.length})`}>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.deckId}>
            <Link href={`/user/teams/${cohortId}/submissions/${row.deckId}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-muted/40">
              <span className="min-w-0">
                <span className="block break-words text-sm font-bold">{row.startup}</span>
                {row.track ? <span className="block text-xs font-semibold text-muted-foreground">{row.track}</span> : null}
              </span>
              <StatePill tone={REASONS[row.reason].tone}>{REASONS[row.reason].label}</StatePill>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
