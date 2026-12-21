'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/score'
import { Skeleton } from '@/components/ui/skeleton'
import { CopySubmitLinkButton } from '@/components/teams/workspace/copy-submit-link-button'
import { LeaderboardTable, NotRankedList } from '@/components/teams/workspace/team-leaderboard'
import { rankRows } from '@/lib/workspace/leaderboard/rank'
import { leaderboardCsv, readShortlistSize } from '@/lib/workspace/leaderboard/shortlist'
import {
  TeamDataError,
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

const ALL = ''

export default function TeamLeaderboardPage() {
  const {
    cohort,
    cohortLoading,
    cohortError,
    leaderboard,
    leaderboardLoading,
    leaderboardError,
    leaderboardReady,
    loadCohort,
    loadLeaderboard,
  } = useTeamWorkspace()
  const [track, setTrack] = useState(ALL)
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // The shortlist size lives in the address (?top=10), so a shared link keeps it.
  const shortlistSize = readShortlistSize(searchParams.get('top'))
  const setShortlistSize = (value: string) => {
    const next = new URLSearchParams(searchParams.toString())
    const size = readShortlistSize(value)
    if (size) next.set('top', String(size))
    else next.delete('top')
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false })
  }

  useEffect(() => {
    if (cohort?.can_manage) void loadLeaderboard(true)
  }, [cohort?.can_manage, loadLeaderboard])

  // Within a track, startups are ranked against that track only.
  const rows = useMemo(() => {
    const all = leaderboard?.rows ?? []
    return track === ALL ? all : rankRows(all.filter((row) => row.track === track))
  }, [leaderboard, track])
  const notRanked = useMemo(() => (leaderboard?.notRanked ?? []).filter((row) => track === ALL || row.track === track), [leaderboard, track])

  const exportCsv = () => {
    if (!cohort) return
    const csv = leaderboardCsv(rows, notRanked, shortlistSize, leaderboard?.parts)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${cohort.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'team'}-leaderboard${track ? `-${track.toLowerCase()}` : ''}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (cohortLoading) return <TeamPageSkeleton label="Loading leaderboard" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  const decks = rows.length + notRanked.length
  const average = rows.length ? rows.reduce((sum, row) => sum + row.panelScore, 0) / rows.length : null
  const shortlistOptions = [...new Set([3, 5, 10, 20, shortlistSize].filter(Boolean))].sort((a, b) => a - b)
  const selectClass = 'h-10 rounded-[var(--radius-control)] border border-input bg-card px-2.5 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'

  return (
    <TeamDetailShell
      cohort={cohort}
      active="leaderboard"
      actions={cohort.submit_token
        ? <CopySubmitLinkButton token={cohort.submit_token} variant="default" size="md" />
        : <Button asChild variant="outline" className="h-10 font-bold"><Link href={`/user/teams/${cohort.cohort_id}/settings`}>Set up the submit link</Link></Button>}
    >
      {!leaderboardReady && !leaderboardError ? (
        <div role="status" aria-label="Loading leaderboard" className="space-y-6">
          <Skeleton className="h-21 w-full rounded-[var(--radius-panel)]" />
          <div className="rounded-[var(--radius-panel)] border border-border px-6 py-2">
            {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 w-5" /><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-3.5 w-11" /><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-3.5 flex-[3]" /></div>)}
          </div>
        </div>
      ) : null}
      {leaderboardError ? <TeamDataError message={leaderboard ? `${leaderboardError}. The leaderboard below may be out of date.` : leaderboardError} onRetry={() => void loadLeaderboard(true)} /> : null}

      {leaderboard ? (
        <>
          {/* Old content stays on screen while it refreshes: only a thin line shows. */}
          {leaderboardLoading && leaderboardReady ? <div role="status" aria-label="Refreshing leaderboard" className="h-0.5 overflow-hidden rounded-[2px] bg-muted"><div className="h-full w-2/5 animate-pulse bg-primary-foreground motion-reduce:animate-none" /></div> : null}

          <dl className="flex min-w-0 flex-wrap overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
            <div className="flex min-w-[17.5rem] flex-[2] flex-col justify-center gap-2.5 px-5.5 py-4">
              <div className="flex items-baseline gap-2.5">
                <dd className="text-[1.75rem] font-black leading-none tracking-[-0.04em] tabular-nums">{rows.length} of {decks}</dd>
                <dt className="text-[0.8125rem] font-semibold text-muted-foreground">{decks === 1 ? 'deck scored' : 'decks scored'}</dt>
              </div>
              <ProgressBar value={rows.length} max={decks} label={`${rows.length} of ${decks} decks scored`} />
            </div>
            {[
              { label: 'Top score', value: rows[0] ? rows[0].panelScore.toFixed(1) : '–' },
              { label: 'Average score', value: average === null ? '–' : average.toFixed(1) },
              { label: 'Not ranked yet', value: String(notRanked.length), href: notRanked.length ? '#not-ranked' : null },
            ].map(item => (
              <div key={item.label} className="-ml-px min-w-[9.375rem] flex-1 border-l border-border px-5 py-3.5">
                <dt className="text-xs font-semibold leading-4 text-muted-foreground">{item.label}</dt>
                <dd className="mt-1 flex flex-wrap items-baseline gap-2.5">
                  <span className="text-2xl font-black leading-none tracking-[-0.04em] tabular-nums">{item.value}</span>
                  {item.href ? <a href={item.href} className="text-[0.8125rem] font-bold underline underline-offset-[3px]">See below</a> : null}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {leaderboard.tracks.length ? (
                <label className="flex items-center gap-2 text-[0.8125rem] font-bold text-muted-foreground">
                  Track
                  <select value={track} onChange={(event) => setTrack(event.target.value)} className={selectClass}>
                    <option value={ALL}>All tracks</option>
                    {leaderboard.tracks.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="flex items-center gap-2 text-[0.8125rem] font-bold text-muted-foreground">
                Shortlist
                <select value={shortlistSize ? String(shortlistSize) : ''} onChange={(event) => setShortlistSize(event.target.value)} className={selectClass}>
                  <option value="">Off</option>
                  {shortlistOptions.map((size) => <option key={size} value={size}>Top {size}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="ghost" className="h-10 font-bold"><Link href={`/user/teams/${cohort.cohort_id}/analysis`}>Score analysis</Link></Button>
              <Button type="button" variant="outline" className="h-10 font-bold" disabled={!rows.length && !notRanked.length} onClick={exportCsv}>
                <Download className="size-4" />Export
              </Button>
            </div>
          </div>

          {rows.length ? (
            <section aria-label="Leaderboard" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
              <LeaderboardTable cohortId={cohort.cohort_id} rows={rows} shortlistSize={shortlistSize} parts={leaderboard?.parts} />
            </section>
          ) : (
            <section className="flex min-w-0 flex-col items-start gap-3 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-6">
              <p className="text-sm font-bold leading-5">{decks ? 'No ranked startups yet' : 'No decks yet'}</p>
              <p className="text-sm font-semibold leading-5 text-muted-foreground">{decks ? 'A startup ranks once the judges score its latest deck.' : 'Send founders the submit link to get started.'}</p>
              {!decks && cohort.submit_token ? <CopySubmitLinkButton token={cohort.submit_token} variant="default" size="md" /> : null}
            </section>
          )}
          <NotRankedList cohortId={cohort.cohort_id} rows={notRanked} />
        </>
      ) : null}
    </TeamDetailShell>
  )
}
