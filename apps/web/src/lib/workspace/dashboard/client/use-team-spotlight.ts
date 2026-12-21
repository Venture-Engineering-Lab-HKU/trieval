'use client'

import { useEffect, useState } from 'react'
import { teamWorkspaceClient } from '@/lib/workspace/team-workspace/browser-client'
import type { TeamWorkspaceClient } from '@/lib/workspace/team-workspace/client'
import type { CohortDetail } from '@/lib/workspace/team-workspace/contracts'
import type { Leaderboard } from '@/lib/workspace/leaderboard/contracts'

// Home leads with one team the person manages: its saved details (dates,
// submit link) and its leaderboard. Both are the team pages' own reads.
export type TeamSpotlight = { cohort: CohortDetail; leaderboard: Leaderboard }
export type TeamSpotlightRead =
  | { state: 'idle'; value: null }
  | { state: 'loading'; value: null }
  | { state: 'unavailable'; value: null }
  | { state: 'ready'; value: TeamSpotlight }

const IDLE: TeamSpotlightRead = { state: 'idle', value: null }
const LOADING: TeamSpotlightRead = { state: 'loading', value: null }

export function useTeamSpotlight(teamId: string | null, client: Pick<TeamWorkspaceClient, 'readCohort' | 'readLeaderboard'> = teamWorkspaceClient) {
  const [result, setResult] = useState<{ teamId: string | null; read: TeamSpotlightRead }>({ teamId: null, read: IDLE })
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!teamId) {
      setResult({ teamId: null, read: IDLE })
      return
    }
    let current = true
    setResult({ teamId, read: LOADING })
    void Promise.all([client.readCohort(teamId), client.readLeaderboard(teamId)])
      .then(([cohort, leaderboard]) => { if (current) setResult({ teamId, read: { state: 'ready', value: { cohort, leaderboard } } }) })
      .catch(() => { if (current) setResult({ teamId, read: { state: 'unavailable', value: null } }) })
    return () => { current = false }
  }, [teamId, client, revision])

  return {
    read: !teamId ? IDLE : result.teamId === teamId ? result.read : LOADING,
    retry: () => setRevision(value => value + 1),
  }
}
