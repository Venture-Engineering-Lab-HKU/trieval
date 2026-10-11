import { Button } from '@/components/ui/button'
import { ModalShell } from './workspace-ui'

export function ExportModal({
  exportingType,
  onExport,
  onClose,
}: {
  exportingType: 'summary' | 'detailed' | null
  onExport: (type: 'summary' | 'detailed') => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Export results"
      subtitle="Export is useful, but not part of the everyday comparison task, so it stays out of the main workspace."
      maxWidth="max-w-[620px]"
      onClose={onClose}
    >
      <div className="grid min-w-0 gap-3">
        <Button variant="ghost" size="sm"
          type="button"
          onClick={() => onExport('summary')}
          disabled={exportingType !== null}
          className="inline-block h-auto min-w-0 whitespace-normal rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5 text-left transition hover:border-primary hover:bg-success-surface disabled:opacity-50"
        >
          <div className="text-lg font-semibold">Summary CSV</div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">One row per submission with rank, score, votes, and status.</p>
        </Button>
        <Button variant="ghost" size="sm"
          type="button"
          onClick={() => onExport('detailed')}
          disabled={exportingType !== null}
          className="inline-block h-auto min-w-0 whitespace-normal rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5 text-left transition hover:border-primary hover:bg-success-surface disabled:opacity-50"
        >
          <div className="text-lg font-semibold">Detailed CSV</div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">Reviewer-level rows for deeper analysis outside the app.</p>
        </Button>
      </div>
    </ModalShell>
  )
}
