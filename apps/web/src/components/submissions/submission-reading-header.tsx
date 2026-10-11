import { Braces, Download, FileText, Layers3, Plus, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import { isVideoUrl } from './submission-report-workspace'
import { ReportPageHeader, SubmissionStateBadge } from './report-page-header'

// Personal/standalone reading actions share one responsive view. Callers retain
// their route gate, status-label differences, mutations and export serializers.
export function SubmissionReadingHeader({ title, backHref, backLabel, branch, reportModeLabel, teamLabel, statusLabel,
  runningBranchId, onNewVersion, onMaterial, onVersions, onRawData, onExport, onEvaluation }: {
  title: string; backHref: string; backLabel: string; branch: BranchPayload | null
  reportModeLabel: string; teamLabel: string; statusLabel?: string; runningBranchId: string | null
  onNewVersion: () => void; onMaterial: () => void; onVersions: () => void
  onRawData: () => void; onExport: () => void; onEvaluation: () => void
}) {
  return (
    <ReportPageHeader title={title} backHref={backHref} backLabel={backLabel}
      metadata={<><Badge variant="outline">{branch?.branch_name || 'Version'}</Badge><Badge variant="outline">{reportModeLabel}</Badge><Badge variant="outline">{teamLabel}</Badge>{branch ? <SubmissionStateBadge status={branch.status} label={statusLabel} /> : null}</>}
      actions={<>
        <Button type="button" variant="outline" onClick={onNewVersion}><Plus className="size-4" />New version</Button>
        <Button type="button" variant="outline" onClick={onMaterial} disabled={!branch?.file_url}><FileText className="size-4" />{isVideoUrl(branch) ? 'Video' : 'Material'}</Button>
        <Button type="button" variant="outline" onClick={onVersions}><Layers3 className="size-4" />Versions</Button>
        {branch && branch.reports.length > 0 ? <>
          <Button type="button" variant="outline" onClick={onRawData}><Braces className="size-4" />Raw data</Button>
          <Button type="button" variant="outline" onClick={onExport}><Download className="size-4" />Export</Button>
        </> : null}
        {branch && branch.requested_evaluation_mode !== 'human' ? (
          <Button type="button" onClick={onEvaluation} disabled={runningBranchId === branch.branch_id || branch.status === 'evaluating'}><RotateCcw className={runningBranchId === branch.branch_id ? 'size-4 animate-spin' : 'size-4'} />{runningBranchId === branch.branch_id ? 'Starting' : branch.latest_report ? 'Re-evaluate' : 'Run evaluation'}</Button>
        ) : branch?.requested_evaluation_mode === 'human' ? <Button type="button" variant="outline" disabled>Awaiting human review</Button> : null}
      </>}
    />
  )
}
