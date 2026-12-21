'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { TeamNotFound, TeamPageSkeleton } from './_components/team-detail-ui'
import { useTeamWorkspace } from './_components/team-workspace-provider'

// A team opens on its leaderboard for managers and on its decks for everyone
// else (owner-approved redesign, 21 December 2026). The old Overview's submit
// link lives in Setup.
export default function UserTeamEntryPage() {
  const router = useRouter()
  const { cohort, cohortLoading, cohortError, loadCohort } = useTeamWorkspace()
  const target = cohort ? `/user/teams/${cohort.cohort_id}/${cohort.can_manage ? 'leaderboard' : 'submissions'}` : null

  useEffect(() => {
    if (target) router.replace(target)
  }, [router, target])

  if (!cohortLoading && !cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  return <TeamPageSkeleton label="Opening team" />
}
