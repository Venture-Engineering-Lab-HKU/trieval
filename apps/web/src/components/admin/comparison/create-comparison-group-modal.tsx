import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { cn } from '@/lib/utils'
import type { JudgeAssignmentMode } from '@/lib/types'
import { COMPARISON_TRACKS } from '@/lib/workspace/comparison-track'
import { hasTeamName } from '@/lib/workspace/comparison/queue'
import { formatPanelMode, getJudgeSubtitle } from '@/lib/workspace/comparison/list-view'
import type { ComparisonGroupsController } from '@/lib/workspace/comparison/use-comparison-groups'

type Props = Pick<ComparisonGroupsController,
  | 'creating' | 'groupName' | 'selectedTrack' | 'judgeAssignmentMode'
  | 'selectedJudgeIds' | 'queue' | 'judges' | 'fileInputRef'
  | 'trackJudges' | 'queueSummary' | 'createDisabled'
  | 'handleFiles' | 'updateQueueItem' | 'removeQueueItem' | 'clearQueue'
  | 'toggleJudge' | 'handleCreateGroup' | 'setGroupName' | 'setSelectedTrack'
  | 'setJudgeAssignmentMode' | 'setSelectedJudgeIds' | 'setShowCreateModal'
>

export function CreateComparisonGroupModal({
  creating, groupName, selectedTrack, judgeAssignmentMode, selectedJudgeIds,
  queue, judges, fileInputRef, trackJudges, queueSummary, createDisabled,
  handleFiles, updateQueueItem, removeQueueItem, clearQueue, toggleJudge,
  handleCreateGroup, setGroupName, setSelectedTrack, setJudgeAssignmentMode,
  setSelectedJudgeIds, setShowCreateModal,
}: Props) {
  return (
    <Dialog label="Create review group" labelledBy="create-review-group-title"
      describedBy="create-review-group-description" onClose={() => setShowCreateModal(false)}
      className="flex w-[min(1180px,calc(100vw-1.5rem))] flex-col overflow-hidden">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-border p-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">New admin batch</p>
          <h2 id="create-review-group-title" className="mt-1 break-words text-2xl font-semibold">Create review group</h2>
          <p id="create-review-group-description" className="mt-2 text-sm leading-6 text-muted-foreground">
            Upload PDF pitches, choose the reviewer panel, and create the group in one pass.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>Close</Button>
      </header>

      {/* Closing does not cancel the command. Preserve the existing dismissal policy. */}
      <div className="@container min-h-0 min-w-0 flex-1 overflow-y-auto p-5" aria-busy={creating}>
        <div className="grid min-w-0 gap-5 @3xl:grid-cols-2">
          <Field id="groupName" label="Group name">
            {(control) => <Input {...control} value={groupName}
              onChange={(event) => setGroupName(event.target.value)} placeholder="Example: Demo finalist review" />}
          </Field>
          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold">Track</h3>
            <div role="group" aria-label="Track" className="grid min-w-0 gap-2 @sm:grid-cols-3">
              {COMPARISON_TRACKS.map((track) => (
                <Button key={track} type="button" variant="outline" aria-pressed={selectedTrack === track}
                  onClick={() => setSelectedTrack(track)}
                  className={cn('h-auto min-h-11 whitespace-normal break-words px-3 py-2',
                    selectedTrack === track && 'border-primary bg-success-surface text-success hover:bg-success-surface')}>
                  {track}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <section className="mt-6 min-w-0 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4">
          <h3 className="text-lg font-semibold">Reviewer panel</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Lock a panel, auto-assign reviewers, or use every judge for calibration.
          </p>
          <div role="group" aria-label="Reviewer panel mode" className="mt-4 grid min-w-0 gap-2 @lg:grid-cols-3">
            {(['fixed', 'flexible', 'all'] as JudgeAssignmentMode[]).map((mode) => (
              <Button key={mode} type="button" variant="outline" aria-pressed={judgeAssignmentMode === mode}
                onClick={() => {
                  setJudgeAssignmentMode(mode)
                  if (mode !== 'fixed') setSelectedJudgeIds([])
                }}
                className={cn('h-auto min-h-11 whitespace-normal break-words',
                  judgeAssignmentMode === mode && 'border-primary bg-success-surface text-success hover:bg-success-surface')}>
                {formatPanelMode(mode)}
              </Button>
            ))}
          </div>

          {judgeAssignmentMode === 'fixed' ? (
            <div className="mt-4 min-w-0">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">{selectedJudgeIds.length} selected from {trackJudges.length} available</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setSelectedJudgeIds(trackJudges.map((judge) => judge.judge_id))}>Select track judges</Button>
                  <Button type="button" variant="outline" onClick={() => setSelectedJudgeIds([])}>Clear</Button>
                </div>
              </div>
              <div role="group" aria-label="Fixed panel judges" className="mt-3 grid min-w-0 gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
                {trackJudges.map((judge) => (
                  <Button key={judge.judge_id} type="button" variant="outline"
                    aria-label={`Select judge ${judge.name}`} aria-pressed={selectedJudgeIds.includes(judge.judge_id)}
                    onClick={() => toggleJudge(judge.judge_id)}
                    className={cn('h-auto min-h-22 max-w-full items-start justify-between gap-3 whitespace-normal p-3 text-left',
                      selectedJudgeIds.includes(judge.judge_id) && 'border-primary bg-success-surface text-success hover:bg-success-surface')}>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-semibold">{judge.name}</span>
                      <span className="mt-1 block break-words text-xs font-normal leading-5">{getJudgeSubtitle(judge)}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-muted/40 px-2 py-1 text-xs" title="Current workload">{judge.current_workload || 0}</span>
                  </Button>
                ))}
              </div>
              {trackJudges.length === 0 ? <p className="mt-3 rounded-[var(--radius-control)] bg-card p-4 text-sm text-muted-foreground">No judges are available for this track.</p> : null}
            </div>
          ) : (
            <p className="mt-4 rounded-[var(--radius-control)] bg-card p-4 text-sm leading-6 text-muted-foreground">
              {judgeAssignmentMode === 'all'
                ? `Every available judge (${judges.length}) will review each PDF. Use this for calibration or a full benchmark run.`
                : 'The system will assign judges per PDF from the selected track, using workload as the first balancing signal.'}
            </p>
          )}
        </section>

        <section className="mt-6 min-w-0 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 p-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold">Pitch PDFs</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">PDF decks are added to this group and named before upload.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden"
                onChange={(event) => handleFiles(event.target.files)} />
              <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>Choose PDFs</Button>
              {queue.length > 0 ? <Button type="button" variant="outline" onClick={clearQueue}>Clear queue</Button> : null}
            </div>
          </div>
          <dl className="mt-4 grid min-w-0 grid-cols-2 gap-3 @xl:grid-cols-4">
            {[
              { label: 'Queued', value: queueSummary.total },
              { label: 'Ready', value: queueSummary.ready },
              { label: 'Need names', value: queueSummary.needsTeam },
              { label: 'Uploaded', value: queueSummary.uploaded },
            ].map(({ label, value }) => (
              <div key={label} className="min-w-0 rounded-[var(--radius-control)] bg-card p-3">
                <dt className="break-words text-xs font-semibold text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {queue.length > 0 ? (
            <div className="mt-4 min-w-0 space-y-3">
              {queue.map((item, index) => (
                <div key={item.id} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] border border-border bg-card p-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">#{index + 1}</p>
                    <p className="mt-1 break-words text-sm font-semibold">{item.sourceLabel}</p>
                  </div>
                  <Field label={`Submission name for ${item.sourceLabel}`} error={item.error}
                    hint={!hasTeamName(item) ? 'Add a name to include this PDF in the upload.' : undefined}>
                    {(control) => <Input {...control} value={item.teamName}
                      onChange={(event) => updateQueueItem(item.id, { teamName: event.target.value, status: 'pending', error: undefined })}
                      placeholder="Submission name" />}
                  </Field>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 @2xl:col-span-2">
                    <Badge variant="outline">{!hasTeamName(item) ? 'Needs name' : item.status === 'success' ? 'Uploaded' : item.status}</Badge>
                    <Button type="button" variant="outline" aria-label={`Remove ${item.sourceLabel}`} onClick={() => removeQueueItem(item.id)}>Remove</Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
      <footer className="flex min-w-0 flex-wrap justify-end gap-3 border-t border-border p-5">
        <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>Cancel</Button>
        <Button type="button" onClick={handleCreateGroup} disabled={createDisabled}>{creating ? 'Creating group…' : 'Create review group'}</Button>
      </footer>
    </Dialog>
  )
}
