'use client'

import type { FormEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { SubmissionDetailFooter, SubmissionDetailModal } from './submission-detail'
import { SubmissionFormSection, SubmissionOptionCards } from './submission-wizard'
import { SubmissionActionDialog } from './submission-action-dialog'
import { SubmissionVersionForm, SubmissionFreshJudgesField } from './submission-version-form'
import { SubmissionJudgeCard } from './submission-judge-card'
import { SubmissionCreationProgress } from './submission-creation-progress'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type {
  ReviewerOption, ReviewerSelection, ReviewerReadState, EvaluationDepth, EvaluationJobEvent, EvaluationJobPayload,
} from '@/lib/workspace/submissions/team-submission-detail'

export function AddVersionPanel({
  branchName, branchNotes, branchFile, useDifferentJudges, hasPreviousVersionsEvaluated, inputRef, addingBranch,
  onNameChange, onNotesChange, onFileChange, onUseDifferentJudgesChange, onCancel, onSubmit,
  versionLabelPlaceholder = 'Updated evidence, final revision...',
}: {
  versionLabelPlaceholder?: string
  branchName: string
  branchNotes: string
  branchFile: File | null
  useDifferentJudges: boolean
  hasPreviousVersionsEvaluated: boolean
  inputRef: React.RefObject<HTMLInputElement | null>
  addingBranch: boolean
  onNameChange: (v: string) => void
  onNotesChange: (v: string) => void
  onFileChange: (f: File | null) => void
  onUseDifferentJudgesChange: (v: boolean) => void
  onCancel: () => void
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <SubmissionVersionForm name={branchName} notes={branchNotes} file={branchFile}
      inputRef={inputRef} adding={addingBranch} namePlaceholder={versionLabelPlaceholder}
      onNameChange={onNameChange} onNotesChange={onNotesChange} onFileChange={onFileChange}
      onCancel={onCancel} onSubmit={onSubmit}>
      {hasPreviousVersionsEvaluated ? (
        <SubmissionFreshJudgesField checked={useDifferentJudges} onChange={onUseDifferentJudgesChange}
          description="Carry this into evaluation and avoid judges who already reviewed earlier versions." />
      ) : null}
    </SubmissionVersionForm>
  )
}

export function EvaluationSetupPanel({
  version, judges, evaluationDepth, judgeSelection, selectedJudgeIds,
  useDifferentJudges, hasPreviousVersionsEvaluated, notes, starting,
  onEvaluationDepthChange, onJudgeSelectionChange, onSelectedJudgeIdsChange,
  onUseDifferentJudgesChange, onNotesChange, onCancel, onStart,
  showCustomBadge = false, reviewerState = 'ready', onRetryReviewers,
}: {
  version: BranchPayload
  judges: ReviewerOption[]
  evaluationDepth: EvaluationDepth
  judgeSelection: ReviewerSelection
  selectedJudgeIds: string[]
  useDifferentJudges: boolean
  hasPreviousVersionsEvaluated: boolean
  notes: string
  starting: boolean
  onEvaluationDepthChange: (v: EvaluationDepth) => void
  onJudgeSelectionChange: (v: ReviewerSelection) => void
  onSelectedJudgeIdsChange: (ids: string[]) => void
  onUseDifferentJudgesChange: (v: boolean) => void
  onNotesChange: (v: string) => void
  onCancel: () => void
  onStart: () => void
  showCustomBadge?: boolean
  reviewerState?: ReviewerReadState
  onRetryReviewers?: () => void
}) {
  const isReEvaluation = Boolean(version.latest_report)
  const showDifferentJudgesOption = (isReEvaluation || hasPreviousVersionsEvaluated) && judgeSelection === 'random'

  const toggleJudge = (id: string) => {
    if (selectedJudgeIds.includes(id)) { onSelectedJudgeIdsChange(selectedJudgeIds.filter((j) => j !== id)); return }
    if (selectedJudgeIds.length >= 3) return
    onSelectedJudgeIdsChange([...selectedJudgeIds, id])
  }

  return (
    <SubmissionActionDialog label="Evaluation setup" eyebrow={`${isReEvaluation ? 'Re-evaluate' : 'Evaluation setup'} · ${version.branch_name}`}
      title={isReEvaluation ? 'Re-evaluate this version' : 'Start evaluation'} onClose={onCancel}>
      <div className="min-w-0 space-y-5" aria-busy={starting}>
        <SubmissionFormSection title="Judge selection" description="Choose whether the system should balance the panel automatically or let you pick the reviewers.">
          <SubmissionOptionCards label="Judge selection" value={judgeSelection} onChange={onJudgeSelectionChange}
            columnsClassName="@sm:grid-cols-2" options={[
              { value: 'random', label: 'Auto-select 3 judges', description: 'Balanced selection with workload awareness.' },
              { value: 'manual', label: 'Choose judges', description: 'Pick exactly 3 judges from the panel.' },
            ]} />
        </SubmissionFormSection>
        {judgeSelection === 'manual' ? (
          <section className="min-w-0 space-y-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">Select judges</h3>
              <p role="status" className="text-sm text-muted-foreground">{selectedJudgeIds.length}/3 selected</p>
            </div>
            {reviewerState === 'loading' ? <p role="status" className="text-sm text-muted-foreground">Loading reviewers…</p>
              : reviewerState === 'unavailable' ? (
                <div role="alert" className="space-y-3 rounded-[var(--radius-control)] border border-border p-4">
                  <p className="text-sm text-destructive">Reviewers could not be loaded.</p>
                  {onRetryReviewers ? <Button type="button" variant="outline" onClick={onRetryReviewers}>Retry reviewers</Button> : null}
                </div>
              ) : judges.length === 0 ? (
                <p className="rounded-[var(--radius-control)] bg-muted/40 p-4 text-sm text-muted-foreground">Judges not available. Use auto-select or try again.</p>
              ) : (
                <div role="group" aria-label="Manual evaluation judges" className="grid min-w-0 gap-3 @sm:grid-cols-2">
                  {judges.map(judge => (
                    <SubmissionJudgeCard key={judge.reviewer_id} judge={judge}
                      selected={selectedJudgeIds.includes(judge.reviewer_id)}
                      disabled={!selectedJudgeIds.includes(judge.reviewer_id) && selectedJudgeIds.length >= 3}
                      showCustomBadge={showCustomBadge} expertiseLimit={2} showInvestmentStrategy={false}
                      onToggle={() => toggleJudge(judge.reviewer_id)} />
                  ))}
                </div>
              )}
          </section>
        ) : null}
        {showDifferentJudgesOption ? (
          <SubmissionFreshJudgesField checked={useDifferentJudges} onChange={onUseDifferentJudgesChange}
            description="Avoids judges who already evaluated an earlier version of this submission." />
        ) : null}
        <SubmissionFormSection title="Evaluation depth"
          description="Choose this before running. Fast returns concise results; Detailed asks the same judges for fuller reasoning.">
          <SubmissionOptionCards label="Evaluation depth" value={evaluationDepth} onChange={onEvaluationDepthChange}
            columnsClassName="@sm:grid-cols-2" options={[
              { value: 'fast', label: 'Fast', description: 'Required scores and concise judge feedback.' },
              { value: 'detailed', label: 'Detailed', description: 'Fuller judge reasoning and recommendations.' },
            ]} />
        </SubmissionFormSection>
        <Field label="Notes for judges" hint="Add context, instructions, or areas you want judges to focus on.">
          {(control) => <Textarea {...control} value={notes} onChange={event => onNotesChange(event.target.value)}
            placeholder="Add context or focus areas for judges." rows={3} />}
        </Field>
        <SubmissionDetailFooter primaryLabel={starting ? 'Starting...' : 'Start evaluation'}
          primaryDisabled={starting || (judgeSelection === 'manual' && selectedJudgeIds.length !== 3)}
          primaryAction={onStart} secondaryLabel="Cancel" secondaryAction={onCancel} />
      </div>
    </SubmissionActionDialog>
  )
}

export function EvaluationProgressPanel({ job, events, retrying, onRetry, onClose }: {
  job: EvaluationJobPayload
  events: EvaluationJobEvent[]
  retrying: boolean
  onRetry: () => void
  onClose: () => void
}) {
  const done = job.status === 'completed' || job.status === 'partial'
  const failed = job.status === 'failed'
  const canClose = done || failed
  return (
    <SubmissionDetailModal title="Evaluation progress" dismissible={canClose} onClose={onClose}
      maxWidthClassName="max-w-[480px]" showCloseButton={canClose}>
      <div className="min-w-0 space-y-4 p-4 sm:p-6">
        <h2 className="pr-14 text-xl font-semibold">Evaluation progress</h2>
        <SubmissionCreationProgress job={job} events={events} workingLabel="..." completeLabel="Your report is ready" />
        {failed && job.error_message ? <p className="break-words text-sm text-destructive">{job.error_message}</p> : null}
        {canClose ? (
          <div className="flex min-w-0 flex-wrap gap-3 border-t border-border pt-4">
            {failed ? <Button type="button" onClick={onRetry} disabled={retrying}><RotateCcw className="size-4" />{retrying ? 'Retrying...' : 'Try again'}</Button> : null}
            <Button type="button" variant={failed ? 'outline' : 'default'} onClick={onClose}>{done ? 'View report' : 'Close'}</Button>
          </div>
        ) : null}
      </div>
    </SubmissionDetailModal>
  )
}
