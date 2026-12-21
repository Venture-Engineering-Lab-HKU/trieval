'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Download } from 'lucide-react'
import { ContentState } from '@/components/layout/content-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LeaderboardTable, NotRankedList } from '@/components/teams/workspace/team-leaderboard'
import { rankRows } from '@/lib/workspace/leaderboard/rank'
import { leaderboardCsv, readShortlistSize, SHORTLIST_MAX } from '@/lib/workspace/leaderboard/shortlist'
import {
  EmptyState,
  Panel,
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

  return (
    <TeamDetailShell
      cohort={cohort}
      active="leaderboard"
      actions={leaderboard?.tracks.length ? (
        <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          Track
          <select
            value={track}
            onChange={(event) => setTrack(event.target.value)}
            className="h-9 rounded-[var(--radius-control)] border border-border bg-card px-3 text-sm font-semibold text-foreground"
          >
            <option value={ALL}>All tracks</option>
            {leaderboard.tracks.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      ) : null}
    >
      {!leaderboardReady && !leaderboardError ? <ContentState kind="loading" description="Loading leaderboard…" /> : null}
      {leaderboardLoading && leaderboardReady ? <ContentState kind="loading" description="Refreshing leaderboard…" /> : null}
      {leaderboardError ? <TeamDataError message={leaderboard ? `${leaderboardError}. The leaderboard below may be out of date.` : leaderboardError} onRetry={() => void loadLeaderboard(true)} /> : null}

      {leaderboard ? (
        <>
          <Panel
            title="Leaderboard"
            description={`${rows.length} ranked${notRanked.length ? ` · ${notRanked.length} not ranked yet` : ''}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  Shortlist top
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={SHORTLIST_MAX}
                    value={shortlistSize || ''}
                    placeholder="N"
                    onChange={(event) => setShortlistSize(event.target.value)}
                    className="h-9 w-20"
                  />
                </label>
                <Button type="button" variant="outline" size="sm" disabled={!rows.length && !notRanked.length} onClick={exportCsv}>
                  <Download className="size-4" />CSV
                </Button>
              </div>
            }
          >
            {rows.length ? <LeaderboardTable cohortId={cohort.cohort_id} rows={rows} shortlistSize={shortlistSize} parts={leaderboard?.parts} /> : (
              <EmptyState message="No ranked startups yet. A startup ranks once the judge panel scores its latest deck." />
            )}
          </Panel>
          <NotRankedList cohortId={cohort.cohort_id} rows={notRanked} />
        </>
      ) : null}
    </TeamDetailShell>
  )
}
