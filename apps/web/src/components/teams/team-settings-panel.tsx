'use client'

import { useTeamSettings } from '@/lib/workspace/team-settings/client/use-team-settings'
import type { TeamSettingsPanelProps } from '@/lib/workspace/team-settings/contracts'
import { TeamSettingsScreen } from './settings/team-settings-screen'

// Compatibility names for existing callers; the domain owns these contracts.
export type { TeamSettingsTab, TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'

export function TeamSettingsPanel(props: TeamSettingsPanelProps) {
  const controller = useTeamSettings(props)
  return <TeamSettingsScreen cohort={props.cohort} hideTabs={props.hideTabs} controller={controller} />
}
