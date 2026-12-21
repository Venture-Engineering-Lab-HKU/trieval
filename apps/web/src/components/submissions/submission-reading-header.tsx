import { Braces, ChevronDown, Download, FileText, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import { isVideoUrl } from './submission-report-workspace'
import { ReportToolbarHeader } from './report-toolbar-header'

// Personal/standalone reading actions share one responsive view. Callers retain
// their route gate, status-label differences, mutations and export serializers.
export function SubmissionReadingHeader({ title, backHref, backLabel, branch, reportModeLabel, teamLabel, statusLabel,
  runningBranchId, onNewVersion, onMaterial, onVersions, onRawData, onExport, onEvaluation, showRawData = true }: {
  title: string; backHref: string; backLabel: string; branch: BranchPayload | null
  reportModeLabel: string; teamLabel: string; statusLabel?: string; runningBranchId: string | null
  onNewVersion: () => void; onMaterial: () => void; onVersions: () => void
  onRawData: () => void; onExport: () => void; onEvaluation: () => void
  /** Raw data is the saved JSON: a system-admin tool, hidden from everyone else. */
  showRawData?: boolean
}) {
  return (
    <ReportToolbarHeader title={title} backHref={backHref} status={statusLabel || branch?.status}
      metadata={<><span>{reportModeLabel}</span><span>{teamLabel}</span><span className="sr-only">{backLabel}</span></>}
      actions={<>
        <Button type="button" variant="outline" onClick={onVersions}>{branch?.branch_name || 'Version'}<ChevronDown className="size-4" /></Button>
        <Button type="button" variant="outline" onClick={onNewVersion} aria-label="New version" className="xl:size-10 xl:p-0 2xl:h-10 2xl:w-auto 2xl:px-4"><Plus className="size-4" /><span className="xl:sr-only 2xl:not-sr-only">New version</span></Button>
        <Button type="button" variant="outline" onClick={onMaterial} disabled={!branch?.file_url}><FileText className="size-4" />{isVideoUrl(branch) ? 'Video' : 'Material'}</Button>
        {branch && branch.reports.length > 0 ? <>
          {showRawData ? <Button type="button" variant="outline" onClick={onRawData}><Braces className="size-4" />Raw data</Button> : null}
          <Button type="button" variant="outline" onClick={onExport}><Download className="size-4" />Export</Button>
        </> : null}
        {branch && branch.requested_evaluation_mode !== 'human' ? (
          <Button type="button" onClick={onEvaluation} disabled={runningBranchId === branch.branch_id || branch.status === 'evaluating'}><RotateCcw className={runningBranchId === branch.branch_id ? 'size-4 animate-spin' : 'size-4'} />{runningBranchId === branch.branch_id ? 'Starting' : branch.latest_report ? 'Re-evaluate' : 'Run evaluation'}</Button>
        ) : branch?.requested_evaluation_mode === 'human' ? <Button type="button" variant="outline" disabled>Awaiting human review</Button> : null}
      </>}
    />
  )
}
