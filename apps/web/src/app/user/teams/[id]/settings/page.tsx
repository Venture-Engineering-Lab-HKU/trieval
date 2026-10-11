'use client'

import { TeamSettingsPanel } from '@/components/teams/team-settings-panel'
import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'
import {
  Panel,
  SectionHeader,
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
      <SectionHeader
        title="Setup"
        description="Choose the evaluation profile and submission rules used by this team."
      />

      <Panel
        title="Evaluation setup"
        description="Assign an existing profile to this team. Create or edit profiles from Evaluation Profiles, then return here to select one."
      >
        <TeamSettingsPanel
          cohort={cohort}
          onCohortUpdate={updateCohort}
          activeTab="workflow"
          hideTabs
        />
      </Panel>
    </TeamDetailShell>
  )
}
