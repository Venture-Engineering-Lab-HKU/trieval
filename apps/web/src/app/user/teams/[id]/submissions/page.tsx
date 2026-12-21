'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Plus, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScorePill } from '@/components/ui/score'
import { Skeleton } from '@/components/ui/skeleton'
import { CopySubmitLinkButton } from '@/components/teams/workspace/copy-submit-link-button'
import { formatVersionName } from '@/lib/versions/version-format'
import { cn } from '@/lib/utils'
import {
  ExportCsvButton,
  TeamDataError,
  TeamDetailShell,
  TeamNotFound,
  TeamPageSkeleton,
  deckMaterialLabel,
  deckTeamName,
  formatDate,
  type DeckRow,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

type DeckFilter = 'all' | 'scored' | 'scoring' | 'failed'
const FILTERS: Array<{ value: DeckFilter; label: string }> = [{ value: 'all', label: 'All' }, { value: 'scored', label: 'Scored' }, { value: 'scoring', label: 'Scoring' }, { value: 'failed', label: 'Failed' }]

function deckState(deck: DeckRow): 'scored' | 'scoring' | 'failed' | 'waiting' {
  if (deck.status === 'failed') return 'failed'
  if (deck.status === 'completed' || typeof deck.average_score === 'number') return 'scored'
  if (deck.status === 'assigned' || deck.status === 'evaluating') return 'scoring'
  return 'waiting'
}

export default function TeamSubmissionsPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<DeckFilter>('all')
  const {
    cohort,
    cohortLoading,
    cohortError,
    submissions,
    submissionsLoading,
    submissionsError,
    submissionsReady,
    loadCohort,
    loadSubmissions,
  } = useTeamWorkspace()

  useEffect(() => {
    void loadSubmissions()
  }, [loadSubmissions])

  const counts = useMemo(() => {
    const result: Record<DeckFilter, number> = { all: submissions.length, scored: 0, scoring: 0, failed: 0 }
    for (const submission of submissions) { const state = deckState(submission); if (state !== 'waiting') result[state] += 1 }
    return result
  }, [submissions])
  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return submissions.filter(submission => (filter === 'all' || deckState(submission) === filter) && (
      !normalized || [deckTeamName(submission), submission.branch_name, submission.status].some(value => value?.toLowerCase().includes(normalized))
    ))
  }, [filter, query, submissions])

  if (cohortLoading) return <TeamPageSkeleton label="Loading team decks" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />

  const addHref = `/user/new-submission?team_id=${encodeURIComponent(cohort.cohort_id)}`
  const canAdd = cohort.can_manage || cohort.access_role === 'entrepreneur'
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'

  return (
    <TeamDetailShell
      cohort={cohort}
      active="submissions"
      actions={
        <>
          {cohort.can_manage ? <ExportCsvButton cohortId={cohort.cohort_id} /> : null}
          {canAdd ? <Button asChild variant="outline" className="h-10 font-bold"><Link href={addHref}><Plus className="size-4" />Add decks</Link></Button> : null}
          {cohort.can_manage && cohort.submit_token ? <CopySubmitLinkButton token={cohort.submit_token} variant="default" size="md" /> : null}
        </>
      }
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show decks" className="flex flex-wrap gap-1.5">
          {FILTERS.map(option => (
            <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}
              className={cn('h-9 rounded-full px-3.5 text-[0.8125rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', filter === option.value ? 'bg-foreground text-background' : 'bg-muted text-foreground hover:bg-neutral-surface')}>
              {option.label} {submissionsReady && !submissionsError ? <span className="opacity-75">{counts[option.value]}</span> : null}
            </button>
          ))}
        </div>
        <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <Input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search startups" placeholder="Search startups" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
        </div>
      </div>

      {submissionsLoading && submissionsReady ? <div role="status" aria-label="Refreshing decks" className="h-0.5 overflow-hidden rounded-[2px] bg-muted"><div className="h-full w-2/5 animate-pulse bg-primary-foreground motion-reduce:animate-none" /></div> : null}
      {submissionsError ? (
        <TeamDataError message={submissions.length ? `${submissionsError}. Previously loaded decks may be out of date.` : submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      {submissionsError && submissions.length === 0 ? null : (
        <section aria-label="Decks" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
          {!submissionsReady ? (
            <div role="status" aria-label="Loading decks" className="px-3">
              {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-3.5 flex-[2]" /></div>)}
            </div>
          ) : submissions.length === 0 ? (
            <div className="flex flex-col items-start gap-3 px-3 py-4.5">
              <p className="text-sm font-bold leading-5">No decks yet</p>
              <p className="text-sm font-semibold leading-5 text-muted-foreground">{cohort.can_manage ? 'Send founders the submit link to get started, or add decks yourself.' : 'Decks added to this team show up here.'}</p>
              {cohort.can_manage && cohort.submit_token ? <CopySubmitLinkButton token={cohort.submit_token} variant="default" size="md" /> : canAdd ? <Button asChild className="h-10"><Link href={addHref}><Plus className="size-4" />Add decks</Link></Button> : null}
            </div>
          ) : visible.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">No decks match this search or filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-separate border-spacing-0">
                <caption className="sr-only">Decks in this team</caption>
                <thead><tr><th scope="col" className={th}>Startup</th><th scope="col" className={th}>Scored by</th><th scope="col" className={th}>Submitted</th><th scope="col" className={th}>Status</th><th scope="col" className={th}><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {visible.map((submission, index) => {
                    const edge = index === visible.length - 1 ? '' : 'border-b border-border'
                    const state = deckState(submission)
                    const name = deckTeamName(submission)
                    return (
                      <tr key={submission.deck_id}>
                        <th scope="row" className={`${td} ${edge} text-left`}>
                          <span className="block break-words font-bold leading-5">{name}</span>
                          <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{deckMaterialLabel(submission)} · {formatVersionName(submission.branch_name, submission.branch_order)}</span>
                        </th>
                        <td className={`${td} ${edge}`}>{submission.requested_evaluation_mode === 'human' ? 'People' : submission.requested_evaluation_mode === 'hybrid' ? 'AI, then people' : 'AI judges'}</td>
                        <td className={`${td} ${edge} whitespace-nowrap`}><time dateTime={submission.created_at}>{formatDate(submission.created_at)}</time></td>
                        <td className={`${td} ${edge}`}>
                          {state === 'scored' && typeof submission.average_score === 'number' ? <span className="flex items-center gap-2.5"><ScorePill score={submission.average_score > 10 ? submission.average_score / 10 : submission.average_score} /><span className="text-[0.8125rem] font-semibold text-muted-foreground">Scored</span></span>
                            : state === 'scored' ? <span className="text-[0.8125rem] font-bold">Report ready</span>
                            : state === 'failed' ? <span className="flex flex-wrap items-center gap-2.5"><Badge variant="danger" className="font-extrabold">Failed</Badge><span className="text-[0.8125rem] font-semibold text-muted-foreground">Open to retry</span></span>
                            : state === 'scoring' ? <span className="text-[0.8125rem] font-bold">Scoring now</span>
                            : <span className="text-[0.8125rem] font-semibold text-muted-foreground">Not scored yet</span>}
                        </td>
                        <td className={`${td} ${edge} text-right`}>
                          <Link href={`/user/teams/${cohort.cohort_id}/submissions/${submission.deck_id}`} aria-label={`Open ${name}`} className="inline-grid size-11 place-items-center rounded-[var(--radius-control)] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ArrowRight className="size-[1.0625rem]" /></Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {submissionsReady && submissions.length ? <p className="text-[0.8125rem] font-semibold text-muted-foreground">Showing {visible.length} of {submissions.length}</p> : null}
    </TeamDetailShell>
  )
}
