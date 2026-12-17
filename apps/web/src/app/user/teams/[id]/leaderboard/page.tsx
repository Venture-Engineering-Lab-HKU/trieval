'use client'

import { useEffect, useMemo, useState } from 'react'
import { ContentState } from '@/components/layout/content-state'
import { LeaderboardTable, NotRankedList } from '@/components/teams/workspace/team-leaderboard'
import { rankRows } from '@/lib/workspace/leaderboard/rank'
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

  useEffect(() => {
    if (cohort?.can_manage) void loadLeaderboard(true)
  }, [cohort?.can_manage, loadLeaderboard])

  // Within a track, startups are ranked against that track only.
  const rows = useMemo(() => {
    const all = leaderboard?.rows ?? []
    return track === ALL ? all : rankRows(all.filter((row) => row.track === track))
  }, [leaderboard, track])
  const notRanked = useMemo(() => (leaderboard?.notRanked ?? []).filter((row) => track === ALL || row.track === track), [leaderboard, track])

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
          >
            {rows.length ? <LeaderboardTable cohortId={cohort.cohort_id} rows={rows} /> : (
              <EmptyState message="No ranked startups yet. A startup ranks once the judge panel scores its latest deck." />
            )}
          </Panel>
          <NotRankedList cohortId={cohort.cohort_id} rows={notRanked} />
        </>
      ) : null}
    </TeamDetailShell>
  )
}
