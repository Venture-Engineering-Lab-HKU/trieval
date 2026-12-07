'use client'

import { ContentState } from '@/components/layout/content-state'
import { ExportResultsDialog } from './export-results-dialog'
import { SubmissionDetailDrawer } from './submission-detail'
import { BranchRail, DeckModal, ReportWorkspace, SubmissionRawDataModal } from './submission-report-workspace'
import { AddVersionPanel, EvaluationSetupPanel, EvaluationProgressPanel } from './team-submission-panels'
import type { TeamSubmissionDetailController } from '@/lib/workspace/submissions/client/use-team-submission-detail'
import type { TeamSubmissionContext } from '@/lib/workspace/submissions/team-submission-detail'

export function TeamSubmissionWorkspace({ controller, context, actorId }: {
  controller: TeamSubmissionDetailController
  context: TeamSubmissionContext
  actorId?: string
}) {
  const {
    submission, branches, selectedBranch, selectedReport, inputRef, branchName, branchNotes, branchFile, addingBranch,
    showAddBranch, showDeckPanel, showBranchesPanel, showRawData, showExport, showEvaluationPanel, reviewers, reviewerState, retryReviewers,
    reviewerSelection, selectedReviewerIds, useDifferentJudges, evaluationNotes, runningBranchId, removingBranchId,
    activeJob, jobEvents, retryingJob, setBranchName, setBranchNotes, setBranchFile, setSelectedBranchId,
    setSelectedReportId, setShowAddBranch, setShowDeckPanel, setShowBranchesPanel, setShowRawData, setShowExport, setShowEvaluationPanel,
    setReviewerSelection, setSelectedReviewerIds, setUseDifferentJudges, setEvaluationNotes,
    handleAddBranch, handleRunEvaluation, handleRetryEvaluation, handleRemoveVersion, exportToCSV, closeProgress,
  } = controller
  if (!submission) return null
  return (
    <>
      {showAddBranch ? (
        <AddVersionPanel
          versionLabelPlaceholder={context.kind === 'team' ? 'Updated evidence, final revision…' : 'Updated evidence, final revision...'}
          branchName={branchName}
          branchNotes={branchNotes}
          branchFile={branchFile}
          useDifferentJudges={useDifferentJudges}
          hasPreviousVersionsEvaluated={branches.some((b) => b.latest_report !== null)}
          inputRef={inputRef}
          addingBranch={addingBranch}
          onNameChange={setBranchName}
          onNotesChange={setBranchNotes}
          onFileChange={setBranchFile}
          onUseDifferentJudgesChange={setUseDifferentJudges}
          onCancel={() => setShowAddBranch(false)}
          onSubmit={handleAddBranch}
        />
      ) : null}

      {showEvaluationPanel && selectedBranch ? (
        <EvaluationSetupPanel
          version={selectedBranch}
          judges={reviewers}
          reviewerState={reviewerState}
          onRetryReviewers={retryReviewers}
          judgeSelection={reviewerSelection}
          selectedJudgeIds={selectedReviewerIds}
          useDifferentJudges={useDifferentJudges}
          hasPreviousVersionsEvaluated={branches.some((b) => b.branch_id !== selectedBranch.branch_id && b.latest_report !== null)}
          notes={evaluationNotes}
          starting={runningBranchId === selectedBranch.branch_id}
          onJudgeSelectionChange={setReviewerSelection}
          onSelectedJudgeIdsChange={setSelectedReviewerIds}
          onUseDifferentJudgesChange={setUseDifferentJudges}
          onNotesChange={setEvaluationNotes}
          onCancel={() => setShowEvaluationPanel(false)}
          onStart={() => handleRunEvaluation(selectedBranch.branch_id)}
        />
      ) : null}

      {activeJob ? (
        <EvaluationProgressPanel
          job={activeJob}
          events={jobEvents}
          retrying={retryingJob}
          onRetry={handleRetryEvaluation}
          onClose={closeProgress}
        />
      ) : null}

      {selectedBranch ? (
        <ReportWorkspace
          branch={selectedBranch}
          actorId={actorId}
          selectedReport={selectedReport}
          selectedReportId={selectedReport?.evaluation_id || null}
          onReportSelect={setSelectedReportId}
        />
      ) : (
        <ContentState kind="empty" level={2} title="Versions" description="No versions found for this submission." />
      )}

      {showDeckPanel ? (
        <DeckModal branch={selectedBranch} onClose={() => setShowDeckPanel(false)} />
      ) : null}

      {showBranchesPanel ? (
        <SubmissionDetailDrawer title="Versions" onClose={() => setShowBranchesPanel(false)}>
          <BranchRail
            branches={branches}
            selectedBranchId={selectedBranch?.branch_id || null}
            onSelect={(branchId) => { setSelectedBranchId(branchId); setShowBranchesPanel(false) }}
            onRemove={context.kind === 'team' ? handleRemoveVersion : undefined}
            removingBranchId={context.kind === 'team' ? removingBranchId : undefined}
          />
        </SubmissionDetailDrawer>
      ) : null}

      {(context.kind === 'standalone' || context.canManage) && showExport && selectedBranch ? (
        <ExportResultsDialog
          report={{ title: submission.title, versionName: selectedBranch.branch_name, teamName: submission.team_context?.name, reports: selectedBranch.reports }}
          onExportCsv={exportToCSV}
          onClose={() => setShowExport(false)}
        />
      ) : null}

      {context.kind === 'standalone' && showRawData && selectedBranch ? (
        <SubmissionRawDataModal
          title={submission.title}
          branch={selectedBranch}
          selectedReport={selectedReport}
          onClose={() => setShowRawData(false)}
        />
      ) : null}
    </>
  )
}
