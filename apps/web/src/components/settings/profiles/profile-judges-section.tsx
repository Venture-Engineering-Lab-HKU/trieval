'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { EditorSectionHeader, ProfileEmptyState } from './profile-editor-parts'
import { Plus, Trash2, Users } from 'lucide-react'

type Props = Pick<
  ProfileEditorController,
  'lockedSystem'
  | 'judgeGroupReady'
  | 'setJudgeModalOpen'
  | 'updateJudge'
  | 'removeJudge'
> & { draft: ProfileDraft; payload: ProfilesPayload }

export function ProfileJudgesSection({
  payload,
  draft,
  lockedSystem,
  judgeGroupReady,
  setJudgeModalOpen,
  updateJudge,
  removeJudge,
}: Props) {
  return (
    <div className="mx-auto max-w-[1360px] space-y-5">
      <EditorSectionHeader
        title="Judge group"
        subtitle="Create a judge pool for this profile. Evaluations select the needed panel from this group."
        action={
          <div className={cn(
            'flex items-center gap-2 rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-semibold',
            judgeGroupReady ? 'bg-success-surface text-success' : 'bg-warning/20 text-warning-foreground'
          )}
          >
            <Users className="size-4" />
            {lockedSystem ? '10 official judges' : `${draft.judges.length} judges`}
          </div>
        }
      />
      <div className="grid min-w-0 gap-4">
        {!lockedSystem ? (
          <div className="rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-success-surface text-success">
                  <Users className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold leading-tight">Judge pool builder</h3>
                  <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-muted-foreground">
                    Create judges yourself, or start from one of the 10 ready-made judges and edit it.
                  </p>
                </div>
              </div>
              <Button onClick={() => setJudgeModalOpen(true)} className="rounded-[var(--radius-control)]">
                <Plus className="size-4" />
                Add judge
              </Button>
            </div>
          </div>
        ) : null}

        {lockedSystem ? (
          <div className="grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-5">
            {payload.systemJudges.map((judge) => (
              <article key={judge.judge_id} className="rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
                <div className="text-sm font-semibold">{judge.name}</div>
                <div className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">
                  {judge.role_label || judge.title || 'Ready-made judge'}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="grid min-w-0 gap-4">
            {draft.judges.length === 0 ? (
              <ProfileEmptyState
                icon={<Users className="size-6" />}
                title="No judges in this profile"
                description="Add at least 3 judges. You can write them yourself or start from ready-made judges and edit them."
                action={
                  <Button onClick={() => setJudgeModalOpen(true)} className="rounded-[var(--radius-control)]">
                    <Plus className="size-4" />
                    Add judge
                  </Button>
                }
              />
            ) : null}

            {draft.judges.map((judge, index) => (
              <article key={`${judge.custom_judge_id || judge.source_judge_id || 'new'}-${index}`} className="rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="grid min-w-0 size-8 place-items-center rounded-[var(--radius-control)] bg-primary text-xs font-semibold text-primary-foreground">
                      {index + 1}
                    </div>
                    <div>
                      <div className="text-base font-semibold">{judge.name || `Judge ${index + 1}`}</div>
                      <div className="text-xs font-semibold text-muted-foreground">{judge.role_label || judge.title || 'Custom profile judge'}</div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => removeJudge(index)} className="rounded-[var(--radius-control)]">
                    <Trash2 className="size-4" />
                    Remove
                  </Button>
                </div>

                <div className="mt-4 grid min-w-0 gap-3 lg:grid-cols-2">
                  <Input
                    value={judge.name}
                    onChange={(event) => updateJudge(index, { name: event.target.value })}
                    placeholder="Judge name"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Input
                    value={judge.role_label}
                    onChange={(event) => updateJudge(index, { role_label: event.target.value })}
                    placeholder="Judge lens, e.g. Environmental Data Reviewer"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Input
                    value={judge.title}
                    onChange={(event) => updateJudge(index, { title: event.target.value })}
                    placeholder="Role/title"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Input
                    value={judge.firm}
                    onChange={(event) => updateJudge(index, { firm: event.target.value })}
                    placeholder="Organization/background"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Input
                    value={judge.expertise}
                    onChange={(event) => updateJudge(index, { expertise: event.target.value })}
                    placeholder="Expertise"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Input
                    value={judge.years_in_vc}
                    onChange={(event) => updateJudge(index, { years_in_vc: event.target.value })}
                    placeholder="Years of experience"
                    type="number"
                    min="0"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <Textarea
                    value={judge.personality}
                    onChange={(event) => updateJudge(index, { personality: event.target.value })}
                    placeholder="Personality and judging style"
                    className="min-h-[104px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm lg:col-span-2"
                  />
                  <Textarea
                    value={judge.investment_strategy}
                    onChange={(event) => updateJudge(index, { investment_strategy: event.target.value })}
                    placeholder="How this judge evaluates submissions"
                    className="min-h-[104px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm lg:col-span-2"
                  />
                </div>

                <div className="mt-4 grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-card p-3 shadow-sm">
                  <div className="grid min-w-0 gap-3 md:grid-cols-3">
                    <label className="grid min-w-0 gap-1">
                      <span className="text-xs font-semibold text-muted-foreground">Strictness</span>
                      <Input
                        value={judge.strictness}
                        onChange={(event) => updateJudge(index, { strictness: event.target.value })}
                        type="number"
                        min="1"
                        max="5"
                        className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                      />
                    </label>
                    <label className="grid min-w-0 gap-1">
                      <span className="text-xs font-semibold text-muted-foreground">Risk tolerance</span>
                      <Input
                        value={judge.risk_tolerance}
                        onChange={(event) => updateJudge(index, { risk_tolerance: event.target.value })}
                        type="number"
                        min="1"
                        max="5"
                        className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                      />
                    </label>
                    <label className="grid min-w-0 gap-1">
                      <span className="text-xs font-semibold text-muted-foreground">Experience level</span>
                      <Input
                        value={judge.experience_level}
                        onChange={(event) => updateJudge(index, { experience_level: event.target.value })}
                        type="number"
                        min="1"
                        max="5"
                        className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                      />
                    </label>
                  </div>
                  <Input
                    value={judge.industry_focus}
                    onChange={(event) => updateJudge(index, { industry_focus: event.target.value })}
                    placeholder="Focus areas, comma separated"
                    className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {(['form', 'prompt'] as const).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        variant={judge.authoring_mode === mode ? 'default' : 'outline'}
                        onClick={() => updateJudge(index, { authoring_mode: mode })}
                        className="rounded-[var(--radius-control)] font-semibold"
                      >
                        {mode === 'form' ? 'Profile fields' : 'Advanced judge prompt'}
                      </Button>
                    ))}
                  </div>
                  {judge.authoring_mode === 'prompt' ? (
                    <Textarea
                      value={judge.prompt_override}
                      onChange={(event) => updateJudge(index, { prompt_override: event.target.value })}
                      placeholder="Judge-specific instructions applied before the profile prompt."
                      className="min-h-[170px] rounded-[var(--radius-control)] border-transparent bg-muted/40 font-mono text-sm leading-6 text-foreground shadow-sm"
                    />
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
