'use client'

import { PageLoader } from '@/components/layout/page-loader'
import { TeamSettingsPanel, type TeamSettingsCohort } from '@/components/teams/team-settings-panel'
import { Panel, SectionHeader, TeamDetailShell, TeamNotFound } from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

export default function TeamSettingsPage() {
  const { cohort, cohortLoading, setCohort } = useTeamWorkspace()

  const updateCohort = (updated: TeamSettingsCohort) => {
    setCohort((current) => current ? { ...current, ...updated } : current)
  }

  if (cohortLoading) return <PageLoader label="Loading settings" />
  if (!cohort) return <TeamNotFound />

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
