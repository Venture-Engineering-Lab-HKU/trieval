'use client'

import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScorePill } from '@/components/ui/score'
import { Skeleton } from '@/components/ui/skeleton'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { displayScore10 } from '@/lib/workspace/submissions/directory-model'
import type { PersonalSubmissionRow } from '@/lib/workspace/submissions/personal-directory-contracts'
import type { DirectoryReadState } from '@/lib/workspace/submissions/directory-contracts'
import type { OwnSubmissionStatusFilter } from '@/lib/workspace/submissions/personal-directory-model'
import { cn } from '@/lib/utils'

// Your own decks (owner-approved redesign, 21 December 2026): one table.

const noop = () => {}

export function PersonalSubmissionDirectoryScreen({
  rows,
  stats,
  readState,
  loadError,
  onRetry,
  query = '',
  statusFilter = 'all',
  filterCounts = { all: stats.submissions, evaluating: 0, completed: 0, failed: 0 },
  filteredCount = rows.length,
  currentPage = 0,
  totalPages = 1,
  firstItem = rows.length ? 1 : 0,
  lastItem = rows.length,
  onQueryChange = noop,
  onStatusChange = noop,
  onPrevious = noop,
  onNext = noop,
}: {
  rows: PersonalSubmissionRow[]
  stats: { submissions: number; versions: number; readyReports: number }
  readState: DirectoryReadState; loadError: string | null; onRetry: () => void
  query?: string
  statusFilter?: OwnSubmissionStatusFilter
  filterCounts?: Record<OwnSubmissionStatusFilter, number>
  filteredCount?: number
  currentPage?: number
  totalPages?: number
  firstItem?: number
  lastItem?: number
  onQueryChange?: (value: string) => void
  onStatusChange?: (value: OwnSubmissionStatusFilter) => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const sourceEmpty = stats.submissions === 0 || (rows.length === 0 && query.length === 0 && statusFilter === 'all')
  const filters: Array<{ value: OwnSubmissionStatusFilter; label: string }> = [{ value: 'all', label: 'All' }, { value: 'completed', label: 'Scored' }, { value: 'evaluating', label: 'Scoring' }, { value: 'failed', label: 'Failed' }]
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Submissions</h1>
          <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">Your own decks and their reports.</p>
        </div>
        <Button asChild className="h-10"><Link href="/user/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
      </header>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show submissions" className="flex flex-wrap gap-1.5">
          {filters.map(option => (
            <button key={option.value} type="button" aria-pressed={statusFilter === option.value} onClick={() => onStatusChange(option.value)}
              className={cn('h-9 rounded-full px-3.5 text-[0.8125rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', statusFilter === option.value ? 'bg-foreground text-background' : 'bg-muted text-foreground hover:bg-neutral-surface')}>
              {option.label} {readState === 'ready' ? <span className="opacity-75">{filterCounts[option.value]}</span> : null}
            </button>
          ))}
        </div>
        <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <Input type="search" value={query} onChange={event => onQueryChange(event.target.value)} aria-label="Search submissions" placeholder="Search your decks" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
        </div>
      </div>

      <h2 className="sr-only">Your submissions</h2>
      {readState === 'unavailable' ? (
        <div role="alert" className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-5">
          <div><p className="text-sm font-bold">Could not load your submissions</p><p className="mt-0.5 text-[0.8125rem] font-semibold text-muted-foreground">{loadError || 'Check your connection.'}</p></div>
          <Button type="button" variant="outline" className="h-10 font-bold" onClick={onRetry}>Try again</Button>
        </div>
      ) : (
        <section aria-label="Your submissions" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
          {readState === 'loading' ? (
            <div role="status" aria-label="Loading submissions" className="px-3">
              {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-6 w-24 rounded-full" /></div>)}
            </div>
          ) : sourceEmpty ? (
            <div className="flex flex-col items-start gap-3 px-3 py-4.5">
              <p className="text-sm font-bold leading-5">No decks yet</p>
              <p className="text-sm font-semibold leading-5 text-muted-foreground">Score a deck to get your first report. A new version of the same deck shows up next to the old one.</p>
              <Button asChild className="h-10"><Link href="/user/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">No decks match this search or filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-separate border-spacing-0">
                <caption className="sr-only">Your submissions</caption>
                <thead><tr><th scope="col" className={th}>Deck</th><th scope="col" className={th}>In</th><th scope="col" className={th}>Updated</th><th scope="col" className={th}>Status</th><th scope="col" className={th}><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {rows.map((row, index) => {
                    const edge = index === rows.length - 1 ? '' : 'border-b border-border'
                    const latestBranch = row.branches[row.branches.length - 1]
                    const score = row.latest_score === null ? null : displayScore10(row.latest_score)
                    const href = `/user/submissions/${row.submission_id}`
                    return (
                      <tr key={row.submission_id}>
                        <th scope="row" className={`${td} ${edge} text-left`}>
                          <Link href={href} className="block break-words font-bold leading-5 hover:underline">{row.title}</Link>
                          <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{latestBranch?.branch_name || 'First version'}{row.branches.length > 1 ? ` · ${row.branches.length} versions` : ''}{row.track ? ` · ${row.track}` : ''}</span>
                        </th>
                        <td className={`${td} ${edge} break-words`}>{row.team_context?.name || 'Just you'}</td>
                        <td className={`${td} ${edge} whitespace-nowrap`}><time dateTime={row.updated_at}>{new Date(row.updated_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time></td>
                        <td className={`${td} ${edge}`}>
                          {score !== null ? <span className="flex items-center gap-2.5"><ScorePill score={score} /><span className="text-[0.8125rem] font-semibold text-muted-foreground">Scored</span></span>
                            : row.latest_status === 'failed' ? <span className="flex flex-wrap items-center gap-2.5"><Badge variant="danger" className="font-extrabold">Failed</Badge><span className="text-[0.8125rem] font-semibold text-muted-foreground">Open to retry</span></span>
                            : <span className="text-[0.8125rem] font-bold">{row.latest_status === 'assigned' || row.latest_status === 'evaluating' ? 'Scoring now' : formatBranchStatus(row.latest_status)}</span>}
                        </td>
                        <td className={`${td} ${edge} text-right`}><Link href={href} aria-label={`Open ${row.title}`} className="inline-grid size-11 place-items-center rounded-[var(--radius-control)] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ArrowRight className="size-[1.0625rem]" /></Link></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {readState === 'ready' && stats.submissions && filteredCount > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 text-[0.8125rem] font-semibold text-muted-foreground">
          <span>Showing {firstItem} to {lastItem} of {filteredCount}</span>
          {totalPages > 1 ? (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="icon" aria-label="Previous submissions page" disabled={currentPage === 0} onClick={onPrevious}><ChevronLeft className="size-4" /></Button>
              <Button type="button" variant="outline" size="icon" aria-label="Next submissions page" disabled={currentPage >= totalPages - 1} onClick={onNext}><ChevronRight className="size-4" /></Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </PageFrame>
  )
}
