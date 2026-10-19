import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  reuseJudges,
  onProfileChange,
  onReuseJudgesChange,
  onCancel,
  onStart,
}: {
  profiles: EvaluationProfileOption[]
  selectedProfileId: string
  currentProfileId: string
  starting: boolean
  reuseJudges: boolean
  onProfileChange: (profileId: string) => void
  onReuseJudgesChange: (reuse: boolean) => void
  onCancel: () => void
  onStart: () => void
}) {
  const selectedProfile = profiles.find((profile) => profile.profile_id === selectedProfileId)
    || SYSTEM_PROFILE_OPTION
  const profileChanged = selectedProfileId !== currentProfileId

  return (
    <SubmissionActionDialog label="Re-evaluate" eyebrow="Re-evaluate" title="Start a new evaluation"
      description="The current report stays in history. Choose the template and whether to keep this judge panel."
      onClose={onCancel}>
      <div className="min-w-0 space-y-5" aria-busy={starting}>
        <section><h3 className="text-sm font-bold">Judges</h3><p className="mt-1 text-xs font-medium text-muted-foreground">Keep the current panel, or ask the selected template for a fresh one.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Button type="button" variant="outline" aria-pressed={reuseJudges} onClick={() => onReuseJudgesChange(true)} className={`h-auto min-h-20 justify-start whitespace-normal p-4 text-left ${reuseJudges ? 'border-foreground' : 'border-border'}`}><span><strong className="block text-sm">Use the current panel</strong><span className="mt-1 block text-xs font-medium text-muted-foreground">Reuse the judges from this report</span></span></Button>
          <Button type="button" variant="outline" aria-pressed={!reuseJudges} onClick={() => onReuseJudgesChange(false)} className={`h-auto min-h-20 justify-start whitespace-normal p-4 text-left ${!reuseJudges ? 'border-foreground' : 'border-border'}`}><span><strong className="block text-sm">Use fresh judges</strong><span className="mt-1 block text-xs font-medium text-muted-foreground">Select again from the template panel</span></span></Button>
        </div></section>
        <section className="min-w-0 space-y-3">
          <div className="grid gap-3">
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
            <div className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-4">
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
          primaryLabel={starting ? 'Starting...' : 'Start evaluation'}
          primaryDisabled={starting}
          primaryAction={onStart}
          secondaryLabel="Cancel"
          secondaryAction={onCancel}
        />
      </div>
    </SubmissionActionDialog>
  )
}
