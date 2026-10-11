'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { OptionCards } from '@/components/ui/option-cards'
import { SettingsActionRow, SettingsFormSection } from '@/components/settings/settings-shell'
import { Loader2, Save } from 'lucide-react'

type Props = Pick<TeamSettingsController,
  'saving' | 'evaluationModePolicy' | 'setEvaluationModePolicy' | 'lockedEvaluationMode' | 'setLockedEvaluationMode'
  | 'submissionOpensAt' | 'setSubmissionOpensAt' | 'submissionClosesAt' | 'setSubmissionClosesAt'
  | 'profiles' | 'selectedProfileId' | 'setSelectedProfileId' | 'savingProfile' | 'activeProfile'
  | 'saveWorkflow' | 'saveTeamProfile'
>

export function TeamWorkflowSettings({
  saving, evaluationModePolicy, setEvaluationModePolicy, lockedEvaluationMode, setLockedEvaluationMode,
  submissionOpensAt, setSubmissionOpensAt, submissionClosesAt, setSubmissionClosesAt,
  profiles, selectedProfileId, setSelectedProfileId, savingProfile, activeProfile, saveWorkflow, saveTeamProfile,
}: Props) {
  return (
    <div className="@container min-w-0 space-y-5">
      <SettingsFormSection title="Evaluation profile"
        description="Team submissions use this fixed profile. Create or edit profiles in Evaluation Profiles, then assign one here.">
        <p className="break-words text-xl font-semibold">{activeProfile?.name || 'Venture Pitch Review'}</p>
        <div className="grid min-w-0 gap-4 @lg:grid-cols-[minmax(0,1fr)_auto] @lg:items-end">
          <Field label="Assigned evaluation profile" hint="Saving this assignment clears the team's previous rubric and instruction overrides.">
            {(control) => <NativeSelect {...control} value={selectedProfileId} onChange={event => setSelectedProfileId(event.target.value)}>
              {profiles.map(profile => <option key={profile.profile_id} value={profile.profile_id}>{profile.name}</option>)}
            </NativeSelect>}
          </Field>
          <div className="flex flex-wrap gap-3" aria-busy={savingProfile}>
            <Button type="button" onClick={saveTeamProfile} disabled={savingProfile}>
              {savingProfile ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Save profile
            </Button>
            <Button asChild variant="outline"><Link href="/user/evaluation-profiles">Manage profiles</Link></Button>
          </div>
        </div>
        <dl className="grid min-w-0 gap-3 @sm:grid-cols-2 @lg:grid-cols-3">
          {[
            ['Rubric', activeProfile?.rubric_version_id ? 'Custom rubric' : 'Venture Pitch Review'],
            ['Instructions', activeProfile?.prompt_version_id ? 'Custom instructions' : 'Default instructions'],
            ['Judges', activeProfile?.judge_selection === 'manual' ? 'Fixed group' : 'Auto-selected'],
          ].map(([label, value]) => <div key={label} className="min-w-0 rounded-[var(--radius-control)] bg-card p-3">
            <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-sm font-semibold">{value}</dd>
          </div>)}
        </dl>
      </SettingsFormSection>
      <SettingsFormSection title="Evaluation mode" description="Decide whether submissions use one review type or let submitters choose when they upload.">
        <OptionCards label="Team evaluation mode policy" value={evaluationModePolicy} onChange={setEvaluationModePolicy}
          columnsClassName="@sm:grid-cols-2" options={[
            { value: 'entrepreneur_choice', label: 'Submitter chooses', description: 'The submitter chooses the review type during upload.' },
            { value: 'locked', label: 'Use one review type', description: 'All team submissions use the selected review type.' },
          ]} />
        {evaluationModePolicy === 'locked' ? <div className="max-w-sm">
          <Field label="Locked review type">
            {(control) => <NativeSelect {...control} value={lockedEvaluationMode}
              onChange={event => setLockedEvaluationMode(event.target.value as typeof lockedEvaluationMode)}>
              <option value="ai">AI</option><option value="human">Human</option><option value="hybrid">Hybrid</option>
            </NativeSelect>}
          </Field>
        </div> : null}
      </SettingsFormSection>
      <SettingsFormSection title="Submission window" description="Leave either date empty if submissions should not be constrained by that side of the window.">
        <div className="grid min-w-0 gap-4 @sm:grid-cols-2">
          <Field id="submissionOpensAt" label="Opens">
            {(control) => <Input {...control} type="datetime-local" value={submissionOpensAt} onChange={event => setSubmissionOpensAt(event.target.value)} />}
          </Field>
          <Field id="submissionClosesAt" label="Closes">
            {(control) => <Input {...control} type="datetime-local" value={submissionClosesAt} onChange={event => setSubmissionClosesAt(event.target.value)} />}
          </Field>
        </div>
      </SettingsFormSection>
      <div aria-busy={saving}>
        <SettingsActionRow><Button type="button" onClick={saveWorkflow} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Save submission rules
        </Button></SettingsActionRow>
      </div>
    </div>
  )
}
