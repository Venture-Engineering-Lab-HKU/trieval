'use client'

import { TeamSettingsPanel } from '@/components/teams/team-settings-panel'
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
      <TeamSettingsPanel
        cohort={cohort}
        onCohortUpdate={updateCohort}
        activeTab="workflow"
        hideTabs
      />
    </TeamDetailShell>
  )
}
