import { Button } from '@/components/ui/button'
import type { GroupDetailsPayload, JudgeOption } from '@/lib/workspace/comparison/contracts'
import { getJudgeSubtitle } from '@/lib/workspace/comparison/read'
import { ModalShell } from './workspace-ui'

export function JudgePanelModal({
  currentJudges,
  availableJudges,
  selectedJudgeIds,
  judgeSelectionChanged,
  running,
  runLocked,
  onToggleJudge,
  onSelectAll,
  onReset,
  onClear,
  onApply,
  onClose,
}: {
  currentJudges: GroupDetailsPayload['judges']
  availableJudges: JudgeOption[]
  selectedJudgeIds: string[]
  judgeSelectionChanged: boolean
  running: boolean
  runLocked: boolean
  onToggleJudge: (judgeId: string) => void
  onSelectAll: () => void
  onReset: () => void
  onClear: () => void
  onApply: () => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Manage judge panel"
      subtitle="Changing the panel is a secondary action because it normally happens less often than reviewing results."
      maxWidth="max-w-[1040px]"
      onClose={onClose}
    >
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <section className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
          <h3 className="text-xl font-semibold">Current panel</h3>
          <div className="mt-4 space-y-3">
            {currentJudges.map((judge) => (
              <div key={judge.judge_id} className="rounded-[var(--radius-control)] bg-card p-4">
                <div className="text-xs font-semibold uppercase text-muted-foreground">{judge.panel_name}</div>
                <div className="mt-1 text-base font-semibold">{judge.name}</div>
                <div className="mt-1 text-xs font-bold text-muted-foreground">{getJudgeSubtitle(judge)}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-xl font-semibold">Select judges</h3>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">{selectedJudgeIds.length} selected</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onSelectAll} className="rounded-full font-semibold">All</Button>
              <Button type="button" variant="outline" size="sm" onClick={onReset} className="rounded-full font-semibold">Reset</Button>
              <Button type="button" variant="outline" size="sm" onClick={onClear} className="rounded-full font-semibold">Clear</Button>
            </div>
          </div>

          <div className="mt-4 grid min-w-0 max-h-[440px] gap-2 overflow-y-auto pr-1 md:grid-cols-2">
            {availableJudges.map((judge) => {
              const selected = selectedJudgeIds.includes(judge.judge_id)
              return (
                <Button variant="ghost" size="sm"
                  key={judge.judge_id}
                  type="button"
                  onClick={() => onToggleJudge(judge.judge_id)}
                  className={["inline-block h-auto min-w-0 whitespace-normal", `rounded-[var(--radius-control)] border p-4 text-left transition ${
                    selected
                      ? 'border-primary bg-primary text-success'
                      : 'border-border bg-muted/40 hover:border-primary hover:bg-success-surface'
                  }`].join(" ")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold">{judge.name}</div>
                      <div className={`mt-1 line-clamp-2 text-xs font-bold ${selected ? 'text-success/75' : 'text-muted-foreground'}`}>
                        {getJudgeSubtitle(judge)}
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${selected ? 'bg-primary/15' : 'bg-card'}`}>
                      {judge.current_workload || 0}
                    </span>
                  </div>
                </Button>
              )
            })}
          </div>
        </section>
      </div>

      <div className="mt-7 flex flex-wrap gap-3 border-t border-border pt-5">
        <Button
          type="button"
          onClick={onApply}
          disabled={running || runLocked || selectedJudgeIds.length === 0 || !judgeSelectionChanged}
          className="h-12 px-7 text-base"
        >
          {running ? 'Starting...' : 'Apply panel and re-evaluate'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} className="h-12 px-7 text-base">
          Cancel
        </Button>
      </div>
    </ModalShell>
  )
}
