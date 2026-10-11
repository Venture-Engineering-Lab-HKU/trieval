import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { GroupDetailsPayload, JudgeOption } from '@/lib/workspace/comparison/contracts'
import { getJudgeSubtitle } from '@/lib/workspace/comparison/read'

export function PanelSummary({
  payload,
  availableJudges,
  onManage,
}: {
  payload: GroupDetailsPayload
  availableJudges: JudgeOption[]
  onManage: () => void
}) {
  if (payload.group.judge_assignment_mode === 'all') {
    return (
      <Card className="rounded-[var(--radius-panel)] bg-card">
        <CardContent className="grid gap-4 p-6 @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-center">
          <div>
            <h2 className="text-lg font-semibold">All judges mode</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
              Every available judge evaluates each PDF when this batch runs.
            </p>
          </div>
          <div className="rounded-[var(--radius-control)] bg-success-surface px-5 py-4 text-center text-success">
            <div className="text-xs font-semibold uppercase">Available</div>
            <div className="mt-1 text-2xl font-semibold">{availableJudges.length}</div>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (payload.group.judge_assignment_mode === 'flexible') {
    return (
      <Card className="rounded-[var(--radius-panel)] bg-card">
        <CardContent className="grid gap-4 p-6 @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-center">
          <div>
            <h2 className="text-lg font-semibold">Auto assigned judges</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
              The system assigns judges per PDF using track fit and workload balance.
            </p>
          </div>
          <div className="rounded-[var(--radius-control)] bg-muted/40 px-5 py-4 text-center">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Pool</div>
            <div className="mt-1 text-2xl font-semibold">{availableJudges.length}</div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="rounded-[var(--radius-panel)] bg-card">
      <CardContent className="p-6">
        <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start @3xl:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Judge panel</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
              Current fixed panel for this batch. Manage it only when you need to re-run with a different panel.
            </p>
          </div>
          <Button variant="outline" onClick={onManage} className="rounded-full font-semibold">
            Manage panel
          </Button>
        </div>
        <div className="mt-5 grid gap-3 @3xl:grid-cols-2 @5xl:grid-cols-3">
          {payload.judges.map((judge) => (
            <div key={judge.judge_id} className="rounded-[var(--radius-control)] bg-muted/40 p-4">
              <div className="text-xs font-semibold uppercase text-muted-foreground">{judge.panel_name}</div>
              <div className="mt-1 text-base font-semibold">{judge.name}</div>
              <div className="mt-1 text-xs font-bold text-muted-foreground">{getJudgeSubtitle(judge)}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
