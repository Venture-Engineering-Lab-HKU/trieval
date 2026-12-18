'use client'

import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'
import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { CalendarClock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { TeamRubricSettings } from './team-rubric-settings'
import { TeamWorkflowSettings } from './team-workflow-settings'
import { TeamNameSettings } from './team-name-settings'
import { TeamInstructionsSettings } from './team-instructions-settings'

type Props = {
  cohort: TeamSettingsCohort | null
  hideTabs?: boolean
  controller: TeamSettingsController
}

export function TeamSettingsScreen({ cohort, hideTabs = false, controller }: Props) {
  const { loading, loadError, retryLoadSettings, selectedTab, selectTab, selectedProfileId } = controller
  if (!cohort) {
    return (
      <ContentState kind="empty" title="No team selected" description="Create or select a team before assigning an evaluation profile and submission rules." />
    )
  }

  return (
    <div className="@container min-w-0 space-y-4 sm:space-y-5">
      {!hideTabs ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Team settings sections">
            <Button
              type="button"
              variant={selectedTab === 'workflow' ? 'default' : 'outline'}
              aria-pressed={selectedTab === 'workflow'}
              onClick={() => selectTab('workflow')}
            >
              <CalendarClock className="size-4" />
              Profile and rules
            </Button>
          </div>
          <Badge variant="outline">
            {selectedProfileId === SYSTEM_PROFILE_ID ? 'System profile' : 'Team profile selected'}
          </Badge>
        </div>
      ) : null}

      {loading ? (
        <ContentState kind="loading" description="Loading team settings…" />
      ) : loadError ? (
        <ContentState kind="error" title="Team settings unavailable" description={loadError}
          action={<Button type="button" variant="outline" onClick={retryLoadSettings}>Retry settings</Button>} />
      ) : selectedTab === 'workflow' ? (
        <>
          <TeamNameSettings {...controller} currentName={cohort.name} />
          <TeamWorkflowSettings {...controller} />
        </>
      ) : selectedTab === 'rubric' ? (
        <TeamRubricSettings {...controller} />
      ) : (
        <TeamInstructionsSettings {...controller} />
      )}
    </div>
  )
}
