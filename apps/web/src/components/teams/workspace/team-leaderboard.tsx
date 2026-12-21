'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProgressBar, ScorePill } from '@/components/ui/score'
import { cn } from '@/lib/utils'
import { PITCH_DECK_SCORING_CONFIG } from '@/lib/evaluation-agent/scoring-config'
import { LEADERBOARD_PARTS, type LeaderboardPart, type LeaderboardRow, type NotRankedReason, type NotRankedRow } from '@/lib/workspace/leaderboard/contracts'
import { isShortlisted } from '@/lib/workspace/leaderboard/shortlist'

// One table: every ranked startup with its panel score, how many judges would
// back it and the part scores. A lime line marks the shortlist. Startups whose
// latest deck has no panel score are listed below with why.

const BACK_IT = PITCH_DECK_SCORING_CONFIG.jevQuestions.scoring.backItScore

const one = (value: number | null) => value === null ? '–' : value.toFixed(1)

const REASONS: Record<NotRankedReason, string> = {
  scoring: 'Scoring now',
  failed: 'Scoring failed',
  'older-method': 'Scored with an older method. Score it again to rank it.',
  'not-scored': 'Not scored yet',
}

const cell = 'px-3 py-3.5 align-middle text-sm'
const head = 'px-3 py-2.5 text-xs font-bold leading-4 text-muted-foreground'

export function LeaderboardTable({ cohortId, rows, shortlistSize = 0, parts = LEADERBOARD_PARTS }: { cohortId: string; rows: LeaderboardRow[]; shortlistSize?: number; parts?: readonly LeaderboardPart[] }) {
  const shortlisted = rows.filter((row) => isShortlisted(row, shortlistSize)).length
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] border-separate border-spacing-0">
          <caption className="sr-only">Startups ranked by panel score</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(head, 'w-12 border-b border-border text-left')}>#</th>
              <th scope="col" className={cn(head, 'border-b border-border text-left')}>Startup</th>
              <th scope="col" className={cn(head, 'border-b border-border text-center')}>Score</th>
              <th scope="col" className={cn(head, 'border-b border-border text-left')}>Judges who would back it</th>
              {parts.map((part) => <th key={part.id} scope="col" className={cn(head, 'border-b border-border text-right')}>{part.label}</th>)}
              <th scope="col" className={cn(head, 'w-12 border-b border-border')}><span className="sr-only">Report</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const inShortlist = isShortlisted(row, shortlistSize)
              // The lime line sits under the last shortlisted row.
              const edge = index === rows.length - 1 ? '' : shortlisted > 0 && index === shortlisted - 1 ? 'border-b-2 border-primary' : 'border-b border-border'
              return (
                <tr key={row.deckId} data-shortlisted={inShortlist || undefined}>
                  <td className={cn(cell, edge)}>
                    <span className={cn('inline-grid size-7 place-items-center rounded-full text-sm font-black tabular-nums', row.rank <= 3 && 'bg-primary text-primary-foreground')}>{row.tied ? `=${row.rank}` : row.rank}</span>
                    {inShortlist ? <span className="sr-only"> (shortlisted)</span> : null}
                  </td>
                  <th scope="row" className={cn(cell, edge, 'text-left')}>
                    <span className="block break-words font-bold leading-5">{row.startup}</span>
                    {row.track ? <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{row.track}</span> : null}
                  </th>
                  <td className={cn(cell, edge, 'text-center')}><ScorePill score={row.panelScore} strongFrom={BACK_IT} /></td>
                  <td className={cn(cell, edge)}>
                    <span className="flex items-center gap-2.5">
                      <span className="min-w-13 whitespace-nowrap font-bold tabular-nums">{row.backers} of {row.judges}</span>
                      <ProgressBar className="w-18" value={row.backers} max={row.judges} label={`${row.backers} of ${row.judges} judges would back ${row.startup}`} />
                    </span>
                  </td>
                  {parts.map((part) => {
                    const value = row.parts[part.id] ?? null
                    return <td key={part.id} className={cn(cell, edge, 'text-right tabular-nums', value !== null && value >= BACK_IT ? 'font-extrabold' : 'font-medium text-muted-foreground')}>{one(value)}</td>
                  })}
                  <td className={cn(cell, edge, 'text-right')}>
                    <Link href={`/user/teams/${cohortId}/submissions/${row.deckId}`} className="inline-grid size-11 place-items-center rounded-[var(--radius-control)] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open ${row.startup}'s report`}>
                      <ArrowRight className="size-[1.0625rem]" />
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {shortlisted > 0 && shortlisted < rows.length ? <p className="px-3 pb-2.5 pt-3 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">The green line is the shortlist: the top {shortlisted} {shortlisted === 1 ? 'is' : 'are'} in.</p> : null}
    </>
  )
}

export function NotRankedList({ cohortId, rows }: { cohortId: string; rows: NotRankedRow[] }) {
  if (!rows.length) return null
  return (
    <section id="not-ranked" aria-labelledby="not-ranked-heading" className="space-y-3">
      <h2 id="not-ranked-heading" className="text-lg font-extrabold leading-6 tracking-[-0.01em]">Not ranked yet <span className="font-bold text-muted-foreground">{rows.length}</span></h2>
      <ul className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-1">
        {rows.map((row) => (
          <li key={row.deckId} className="flex min-w-0 flex-wrap items-center justify-between gap-4 border-b border-border py-3.5 last:border-b-0">
            <span className="min-w-0">
              <span className="block break-words text-sm font-bold leading-5">{row.startup}</span>
              <span className={cn('mt-0.5 block text-xs font-semibold leading-4', row.reason === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{REASONS[row.reason]}{row.track ? ` · ${row.track}` : ''}</span>
            </span>
            <Button asChild variant="outline" size="sm" className="h-9 px-4 font-bold">
              <Link href={`/user/teams/${cohortId}/submissions/${row.deckId}`}>{row.reason === 'failed' ? 'Open to retry' : row.reason === 'older-method' ? 'Open to score again' : 'Open'}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
