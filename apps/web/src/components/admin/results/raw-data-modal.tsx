import { Braces, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SubmissionDetailModal } from '@/components/submissions/submission-detail'
import type { DeckWithTeam } from '@/lib/evaluation/admin-results/contracts'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import { adminResultsRawData } from '@/lib/evaluation/admin-results/read'
import { formatVersionName } from '@/lib/versions/version-format'

export function RawDataModal({
  deck,
  versions,
  reports,
  evaluations,
  onClose,
}: {
  deck: DeckWithTeam
  versions: BranchPayload[]
  reports: EvaluationResultsReport[]
  evaluations: EvaluationWithJudge[]
  onClose: () => void
}) {
  const payload = adminResultsRawData(deck, versions, reports, evaluations)
  const json = JSON.stringify(payload, null, 2)

  return (
    <SubmissionDetailModal title="Raw data" onClose={onClose} maxWidthClassName="max-w-[980px]" alignClassName="items-start overflow-y-auto py-8 sm:p-8">
      <div className="flex max-h-[88vh] flex-col overflow-hidden rounded-[var(--radius-panel)] bg-muted">
        <div className="flex items-start justify-between gap-4 border-b border-border bg-card p-5 pr-16">
          <div>
            <div className="flex items-center gap-2">
              <Braces className="size-4 text-muted-foreground" />
              <h2 className="text-2xl font-semibold">Raw data</h2>
            </div>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              Technical payload for the selected version. This stays out of the main report.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(json)}>
            <Copy className="size-4" />
            Copy
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Version</div>
              <div className="mt-1 break-words text-xl font-semibold">{formatVersionName(deck.branch_name, deck.branch_order)}</div>
            </div>
            <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Reports</div>
              <div className="mt-1 text-xl font-semibold">{reports.length}</div>
            </div>
            <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Versions</div>
              <div className="mt-1 text-xl font-semibold">{versions.length}</div>
            </div>
          </div>
          <pre role="region" aria-label="Raw evaluation data" tabIndex={0} className="mt-4 max-h-[520px] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[var(--radius-card)] bg-muted p-5 text-xs font-semibold leading-relaxed text-foreground">
            {json}
          </pre>
        </div>
      </div>
    </SubmissionDetailModal>
  )
}
