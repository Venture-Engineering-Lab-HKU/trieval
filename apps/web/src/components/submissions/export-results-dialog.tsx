'use client'

import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { downloadReportPdf } from '@/lib/evaluation/reports/report-pdf-download'
import type { ReportPdfInput } from '@/lib/evaluation/reports/report-pdf-model'

const optionClass = 'h-auto w-full min-w-0 flex-col items-start justify-start gap-1 whitespace-normal rounded-[var(--radius-card)] p-4 text-left'

// Owner-approved choice behind the existing Export button. CSV serializers stay with their callers.
export function ExportResultsDialog({ report, onExportCsv, onClose }: {
  report: ReportPdfInput
  onExportCsv: () => void
  onClose: () => void
}) {
  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)

  const exportPdf = async () => {
    if (creatingRef.current) return
    creatingRef.current = true
    setCreating(true)
    try {
      await downloadReportPdf(report)
      onClose()
    } catch (error) {
      console.error('Could not create the PDF report:', error)
      toast.error('Could not create the PDF. Check your connection and try again.')
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  return (
    <Dialog label="Export results" onClose={onClose} dismissible={!creating} closeOnBackdrop size="small">
      <header className="flex items-start justify-between gap-4 border-b border-border p-5">
        <div className="min-w-0">
          <h2 className="text-xl font-bold">Export results</h2>
          <p className="mt-1 break-words text-sm font-medium text-muted-foreground">{report.versionName}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} disabled={creating} aria-label="Close export"><X className="size-4" /></Button>
      </header>
      <div className="grid min-w-0 gap-3 p-5">
        <Button type="button" variant="outline" className={optionClass} onClick={() => void exportPdf()} disabled={creating} aria-busy={creating}>
          <span className="text-base font-bold">{creating ? 'Creating PDF…' : 'PDF report'}</span>
          <span className="text-sm font-medium text-muted-foreground">A readable report to share with students.</span>
        </Button>
        <Button type="button" variant="outline" className={optionClass} onClick={() => { onExportCsv(); onClose() }} disabled={creating}>
          <span className="text-base font-bold">CSV data</span>
          <span className="text-sm font-medium text-muted-foreground">One row per judge, for spreadsheets.</span>
        </Button>
      </div>
    </Dialog>
  )
}
