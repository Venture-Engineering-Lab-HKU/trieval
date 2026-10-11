'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { ModalChoice, ProfileModal } from './profile-editor-parts'
import { AlertTriangle, Check, Copy, FileText, Plus, Trash2, UserRound } from 'lucide-react'

type Props = Pick<
  ProfileEditorController,
  'saving'
  | 'createModalOpen'
  | 'deleteModalOpen'
  | 'judgeModalOpen'
  | 'lockedSystem'
  | 'selectedProfile'
  | 'systemProfile'
  | 'setCreateModalOpen'
  | 'setDeleteModalOpen'
  | 'setJudgeModalOpen'
  | 'startBlank'
  | 'copyProfile'
  | 'addBlankJudge'
  | 'addTemplateJudge'
  | 'addAllOfficialJudges'
  | 'deleteProfile'
> & { draft: ProfileDraft; payload: ProfilesPayload }

export function ProfileEditorDialogs({
  saving,
  payload,
  draft,
  createModalOpen,
  deleteModalOpen,
  judgeModalOpen,
  lockedSystem,
  selectedProfile,
  systemProfile,
  setCreateModalOpen,
  setDeleteModalOpen,
  setJudgeModalOpen,
  startBlank,
  copyProfile,
  addBlankJudge,
  addTemplateJudge,
  addAllOfficialJudges,
  deleteProfile,
}: Props) {
  return (
    <>
      {createModalOpen ? (
        <ProfileModal
          eyebrow="Create profile"
          title="How do you want to start?"
          description="Choose a starting point. Scout opens next to the editable profile so you can shape the rubric, evaluator prompt, and judges immediately."
          onClose={() => setCreateModalOpen(false)}
          footer={
            <Button variant="outline" onClick={() => setCreateModalOpen(false)} className="rounded-[var(--radius-control)]">
              Cancel
            </Button>
          }
        >
          <div className="grid min-w-0 gap-3 lg:grid-cols-3">
            <ModalChoice
              icon={<Plus className="size-5" />}
              title="Start from scratch"
              description="Empty rubric, prompt, and judge group. Best for creating a review beyond the default venture profile."
              onClick={startBlank}
            />
            <ModalChoice
              icon={<FileText className="size-5" />}
              title="Start from default"
              description="Copy Venture Pitch Review with 5 rubric metrics, one evaluator prompt, and the 10 ready-made judges."
              onClick={() => {
                if (systemProfile) copyProfile(systemProfile)
              }}
              disabled={!systemProfile}
            />
            <ModalChoice
              icon={<Copy className="size-5" />}
              title="Copy selected profile"
              description="Use the currently open profile as the starting point, then edit the copy."
              onClick={() => {
                if (selectedProfile) copyProfile(selectedProfile)
              }}
              disabled={!selectedProfile}
            />
          </div>
        </ProfileModal>
      ) : null}

      {judgeModalOpen && !lockedSystem ? (
        <ProfileModal
          eyebrow="Judge group"
          title="Add judges to this profile"
          description="Create judges for this profile or start from ready-made examples. Everything you add here can be edited."
          onClose={() => setJudgeModalOpen(false)}
          maxWidthClassName="max-w-[1080px]"
          footer={
            <>
              <div className="mr-auto rounded-[var(--radius-control)] bg-success-surface px-4 py-2 text-sm font-semibold text-success">
                {draft.judges.length} judges in group
              </div>
              <Button variant="outline" onClick={() => setJudgeModalOpen(false)} className="rounded-[var(--radius-control)]">
                Done
              </Button>
            </>
          }
        >
          <div className="grid min-w-0 gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:items-start">
            <div className="rounded-[var(--radius-control)] bg-primary p-4 text-primary-foreground">
              <div className="grid min-w-0 size-10 place-items-center rounded-[var(--radius-control)] bg-primary text-success">
                <UserRound className="size-6" />
              </div>
              <h3 className="mt-4 text-xl font-semibold">Create a new judge</h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-primary-foreground/70">
                Start with blank fields, then define the judge lens, expertise, personality, and scoring behavior.
              </p>
              <Button
                className="mt-5 rounded-[var(--radius-control)] bg-card text-foreground hover:bg-primary"
                onClick={() => {
                  addBlankJudge()
                  setJudgeModalOpen(false)
                }}
              >
                <Plus className="size-4" />
                Create from scratch
              </Button>
            </div>

            <div className="rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-xl font-semibold">Ready-made judge starters</h3>
                  <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-muted-foreground">
                    Add ready-made judges to this profile, then edit their role, expertise, and judging style.
                  </p>
                </div>
                <Button variant="outline" onClick={addAllOfficialJudges} className="rounded-[var(--radius-control)]">
                  <Copy className="size-4" />
                  Add all
                </Button>
              </div>

              <div className="mt-4 grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-3">
                {payload.systemJudges.map((judge) => {
                  const alreadyAdded = draft.judges.some((item) => item.source_judge_id === judge.judge_id)
                  return (
                    <article key={judge.judge_id} className="rounded-[var(--radius-control)] bg-card p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold">{judge.name}</div>
                          <div className="mt-1 min-h-10 text-xs font-semibold leading-5 text-muted-foreground">
                            {judge.role_label || judge.title || 'Ready-made judge'}
                          </div>
                        </div>
                        {alreadyAdded ? (
                          <span className="grid min-w-0 size-7 shrink-0 place-items-center rounded-[var(--radius-control)] bg-success-surface text-success">
                            <Check className="size-4" />
                          </span>
                        ) : null}
                      </div>
                      <Button
                        variant={alreadyAdded ? 'secondary' : 'outline'}
                        size="sm"
                        className="mt-3 w-full rounded-[var(--radius-control)]"
                        onClick={() => addTemplateJudge(judge)}
                        disabled={alreadyAdded}
                      >
                        {alreadyAdded ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                        {alreadyAdded ? 'Added' : 'Add judge'}
                      </Button>
                    </article>
                  )
                })}
              </div>
            </div>
          </div>
        </ProfileModal>
      ) : null}

      {deleteModalOpen && draft.profile_id && !lockedSystem ? (
        <ProfileModal
          eyebrow="Delete profile"
          title={`Delete ${draft.name || 'this profile'}?`}
          description="This removes the profile and its profile-owned judges. Past evaluation reports keep their saved snapshots."
          onClose={() => setDeleteModalOpen(false)}
          maxWidthClassName="max-w-[620px]"
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={saving} className="rounded-[var(--radius-control)]">
                Cancel
              </Button>
              <Button variant="destructive" onClick={deleteProfile} disabled={saving} className="rounded-[var(--radius-control)]">
                <Trash2 className="size-4" />
                Delete profile
              </Button>
            </>
          }
        >
          <div className="flex gap-3 rounded-[var(--radius-control)] bg-warning/20 p-4 text-warning-foreground shadow-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm font-semibold leading-6">
              If a team or draft submission is using this profile, choose a different profile there before running a new evaluation.
            </p>
          </div>
        </ProfileModal>
      ) : null}
    </>
  )
}
