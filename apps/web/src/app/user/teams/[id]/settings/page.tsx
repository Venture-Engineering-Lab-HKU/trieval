'use client'

import { TeamSetupPanel } from '@/components/teams/settings/team-setup-screen'
import { teamWorkspaceClient } from '@/lib/workspace/team-workspace/browser-client'
import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'
import {
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

export default function TeamSettingsPage() {
  const { cohort, cohortLoading, cohortError, loadCohort, setCohort } = useTeamWorkspace()

  const updateCohort = (updated: TeamSettingsCohort) => {
    setCohort((current) => current ? { ...current, ...updated } : current)
  }

  if (cohortLoading) return <TeamPageSkeleton label="Loading team setup" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  return (
    <TeamDetailShell cohort={cohort} active="settings">
      <TeamSetupPanel
        key={cohort.cohort_id}
        cohort={cohort}
        onCohortUpdate={updateCohort}
        onLinkSaved={(saved) => setCohort((current) => current ? { ...current, ...saved } : current)}
        loadMembers={() => teamWorkspaceClient.readMembers(cohort.cohort_id)}
      />
    </TeamDetailShell>
  )
}
