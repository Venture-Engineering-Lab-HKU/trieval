import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { SubmissionActionDialog } from '@/components/submissions/submission-action-dialog'
import { SubmissionDetailFooter } from '@/components/submissions/submission-detail'
import type { EvaluationProfileOption } from '@/lib/evaluation/admin-results/contracts'
import { SYSTEM_PROFILE_OPTION } from '@/lib/evaluation/admin-results/config'

export function ReEvaluationModal({
  profiles,
  selectedProfileId,
  currentProfileId,
  starting,
  onProfileChange,
  onCancel,
  onStart,
}: {
  profiles: EvaluationProfileOption[]
  selectedProfileId: string
  currentProfileId: string
  starting: boolean
  onProfileChange: (profileId: string) => void
  onCancel: () => void
  onStart: () => void
}) {
  const selectedProfile = profiles.find((profile) => profile.profile_id === selectedProfileId)
    || SYSTEM_PROFILE_OPTION
  const profileChanged = selectedProfileId !== currentProfileId

  return (
    <SubmissionActionDialog label="Re-evaluate" eyebrow="Re-evaluate" title="Choose the evaluation setup"
      description="The current report profile is selected by default. Choose another profile if this run needs a different rubric, prompt, or judge group."
      onClose={onCancel}>
      <div className="min-w-0 space-y-5" aria-busy={starting}>
        <section className="min-w-0 space-y-3">
          <div className="grid gap-3 rounded-[var(--radius-panel)] bg-muted/40 p-5">
            <Field label="Evaluation profile" hint="The selected profile controls the rubric, evaluator instructions, and available judges.">
              {(control) => <NativeSelect {...control}
                value={selectedProfileId}
                onChange={(event) => onProfileChange(event.target.value)}
              >
                {profiles.map((profile) => (
                  <option key={profile.profile_id} value={profile.profile_id}>
                    {profile.name}{profile.profile_id === currentProfileId ? ' · current report' : ''}
                  </option>
                ))}
              </NativeSelect>}
            </Field>
            <div className="rounded-[var(--radius-control)] bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="break-words text-xl font-semibold">{selectedProfile.name}</div>
                {selectedProfileId === currentProfileId ? (
                  <Badge className="border-transparent bg-success-surface text-success hover:bg-success-surface">
                    Current report profile
                  </Badge>
                ) : null}
              </div>
              <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                {selectedProfile.description || selectedProfile.purpose || 'This profile controls the rubric, evaluator instructions, and judge group.'}
              </p>
              {profileChanged ? (
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Judges will be selected from this profile instead of reusing the previous panel.
                </p>
              ) : null}
            </div>
          </div>
        </section>

        <SubmissionDetailFooter
          primaryLabel={starting ? 'Starting...' : 'Start re-evaluation'}
          primaryDisabled={starting}
          primaryAction={onStart}
          secondaryLabel="Cancel"
          secondaryAction={onCancel}
        />
      </div>
    </SubmissionActionDialog>
  )
}
