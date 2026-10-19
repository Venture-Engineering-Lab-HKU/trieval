'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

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
  const saveAll = async () => {
    await saveTeamProfile()
    await saveWorkflow()
  }

  return (
    <section className="@container min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
      <div className="grid min-w-0 lg:grid-cols-[1fr_1fr]">
        <div className="min-w-0 space-y-5 border-border p-6 lg:border-r">
          <Field label="Evaluation template" hint={<>Every team submission uses this template. Changing it clears the team&apos;s earlier rubric and instruction overrides. <Link href="/user/evaluation-profiles" className="font-bold text-foreground hover:underline">Manage templates</Link></>}>
            {(control) => <NativeSelect {...control} value={selectedProfileId} onChange={event => setSelectedProfileId(event.target.value)}>
              {profiles.map(profile => <option key={profile.profile_id} value={profile.profile_id}>{profile.name}</option>)}
            </NativeSelect>}
          </Field>

          <div className="space-y-2">
            <h3 className="text-sm font-bold">Evaluation mode</h3>
            <p className="text-xs font-semibold text-muted-foreground">Use the same mode for every submission, or let submitters choose when they upload.</p>
            <div role="group" aria-label="Team evaluation mode policy" className="grid min-w-0 gap-2 sm:grid-cols-2">
              {[
                { value: 'entrepreneur_choice' as const, label: 'Submitters choose', description: 'AI, human or hybrid at upload' },
                { value: 'locked' as const, label: 'One review type', description: 'Locked for every submission' },
              ].map(option => (
                <Button
                  key={option.value}
                  type="button"
                  variant="outline"
                  aria-pressed={evaluationModePolicy === option.value}
                  onClick={() => setEvaluationModePolicy(option.value)}
                  className={cn(
                    'h-auto min-h-[4.25rem] flex-col items-start whitespace-normal px-4 py-3 text-left',
                    evaluationModePolicy === option.value && 'border-foreground bg-card text-foreground hover:bg-card',
                  )}
                >
                  <span className="text-sm font-bold">{option.label}</span>
                  <span className="text-xs font-semibold text-muted-foreground">{option.description}</span>
                </Button>
              ))}
            </div>
          </div>
          {evaluationModePolicy === 'locked' ? (
            <Field label="Locked review type">
              {(control) => <NativeSelect {...control} value={lockedEvaluationMode}
                onChange={event => setLockedEvaluationMode(event.target.value as typeof lockedEvaluationMode)}>
                <option value="ai">AI</option><option value="human">Human</option><option value="hybrid">Hybrid</option>
              </NativeSelect>}
            </Field>
          ) : null}
        </div>

        <div className="min-w-0 space-y-2 p-6">
          <div>
            <h3 className="text-sm font-bold">Submission window</h3>
            <p className="text-xs font-semibold text-muted-foreground">Leave a date empty if that side of the window shouldn&apos;t be limited.</p>
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field id="submissionOpensAt" label="Opens">
              {(control) => <Input {...control} type="datetime-local" value={submissionOpensAt} onChange={event => setSubmissionOpensAt(event.target.value)} />}
            </Field>
            <Field id="submissionClosesAt" label="Closes">
              {(control) => <Input {...control} type="datetime-local" value={submissionClosesAt} onChange={event => setSubmissionClosesAt(event.target.value)} />}
            </Field>
          </div>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
        <span className="text-xs font-semibold text-muted-foreground">Only managers can change setup</span>
        <Button type="button" onClick={() => void saveAll()} disabled={saving || savingProfile}>
          {saving || savingProfile ? <Loader2 className="size-4 animate-spin" /> : null}Save submission rules
        </Button>
      </footer>
      <span className="sr-only">Active template: {activeProfile?.name || 'Venture Pitch Review'}</span>
    </section>
  )
}
