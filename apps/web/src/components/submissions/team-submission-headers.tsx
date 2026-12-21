'use client'

import { Download, FileText, Layers3, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SubmissionsStatsGrid } from './submissions-overview'
import { ReportPageHeader } from './report-page-header'
import { SubmissionReadingHeader } from './submission-reading-header'
import { RenameStartupDialog } from './rename-startup-dialog'
import { isVideoUrl } from './submission-report-workspace'
import { formatScore } from '@/lib/evaluation/reports/submission-view'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import type { TeamSubmissionDetailController } from '@/lib/workspace/submissions/client/use-team-submission-detail'

type HeaderProps = { controller: TeamSubmissionDetailController; backHref: string }

export function StandaloneTeamSubmissionHeader({ controller, backHref, showRawData = true }: HeaderProps & { showRawData?: boolean }) {
  const { submission, selectedBranch, selectedReport, runningBranchId, setShowAddBranch, setShowDeckPanel,
    setShowBranchesPanel, setShowRawData, setShowEvaluationPanel, setShowExport } = controller
  if (!submission) return null
  const modeLabel = getEvaluationReportModeLabel(selectedReport?.evaluation_depth || getReportModeFromEvidence(selectedReport?.visual_evidence))
  const teamLabel = submission.team_context?.name?.trim() || 'Independent'
  return <SubmissionReadingHeader title={submission.title} backHref={backHref} backLabel="Current results" branch={selectedBranch} reportModeLabel={modeLabel} teamLabel={`Team: ${teamLabel}`} runningBranchId={runningBranchId}
    onNewVersion={() => setShowAddBranch(true)} onMaterial={() => setShowDeckPanel(true)} onVersions={() => setShowBranchesPanel(true)} onRawData={() => setShowRawData(true)} onExport={() => setShowExport(true)} onEvaluation={() => setShowEvaluationPanel(true)} showRawData={showRawData} />
}

export function ScopedTeamSubmissionHeader({ controller, backHref, canManageSubmission }: HeaderProps & { canManageSubmission: boolean }) {
  const { submission, selectedBranch, summary, versionSummary, runningBranchId, removingBranchId, showRename, renamingStartup,
    setShowAddBranch, setShowDeckPanel, setShowBranchesPanel, setShowEvaluationPanel, setShowExport, setShowRename, handleRemoveVersion, renameStartup } = controller
  if (!submission) return null
  return (
    <>
    {canManageSubmission && showRename ? <RenameStartupDialog currentName={submission.title} busy={renamingStartup} onSave={renameStartup} onClose={() => setShowRename(false)} /> : null}
    <ReportPageHeader title={submission.title} backHref={backHref} backLabel="Submissions"
      description={selectedBranch ? `${selectedBranch.branch_name} · ${formatEvaluationMode(selectedBranch.requested_evaluation_mode)}` : 'No version selected'}
      metadata={<><Badge variant="outline">{summary.fileCount} versions</Badge><Badge variant="outline">{summary.totalReportCount} assessments</Badge>{submission.track ? <Badge variant="outline">{submission.track}</Badge> : null}</>}
      actions={<>
        {canManageSubmission ? <Button type="button" variant="outline" onClick={() => setShowRename(true)}><Pencil className="size-4" />Rename</Button> : null}
        <Button type="button" variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}><FileText className="size-4" />{isVideoUrl(selectedBranch) ? 'Video' : 'Material'}</Button>
        <Button type="button" variant="outline" onClick={() => setShowBranchesPanel(true)}><Layers3 className="size-4" />Versions</Button>
        {canManageSubmission && selectedBranch?.reports.length ? <Button type="button" variant="outline" onClick={() => setShowExport(true)}><Download className="size-4" />Export</Button> : null}
        {canManageSubmission ? <Button type="button" variant="outline" onClick={() => setShowAddBranch(true)}><Plus className="size-4" />New version</Button> : null}
        {canManageSubmission && selectedBranch ? <Button type="button" variant="destructive" onClick={() => handleRemoveVersion(selectedBranch)} disabled={removingBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}><Trash2 className="size-4" />{removingBranchId === selectedBranch.branch_id ? 'Removing...' : 'Remove version'}</Button> : null}
        {canManageSubmission && selectedBranch && selectedBranch.requested_evaluation_mode !== 'human' ? <Button type="button" onClick={() => setShowEvaluationPanel(true)} disabled={runningBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}>{runningBranchId === selectedBranch.branch_id ? 'Starting...' : selectedBranch.latest_report ? 'Re-evaluate' : 'Run evaluation'}</Button> : canManageSubmission && selectedBranch?.requested_evaluation_mode === 'human' ? <Button type="button" variant="outline" disabled>Awaiting human review</Button> : null}
      </>}
    >
      {/* Panel (judge-owned) reports carry their score in the report itself, so
          this strip would only show dashes; it stays for older scored reports. */}
      {versionSummary.averageScore !== null ? <SubmissionsStatsGrid columnsClassName="grid-cols-2 xl:grid-cols-4" items={[
        { label: 'Average score', value: formatScore(versionSummary.averageScore), tone: 'success' },
        { label: 'Pass rate', value: versionSummary.passPercent }, { label: 'Assessments', value: String(versionSummary.reportCount) }, { label: 'Best version', value: summary.best?.branch_name || '-' },
      ]} /> : null}
    </ReportPageHeader>
    </>
  )
}
