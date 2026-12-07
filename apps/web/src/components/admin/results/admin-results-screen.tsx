'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { RefreshCw, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { PageLoader } from '@/components/layout/page-loader'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { SubmissionGrowthWorkspace } from '@/components/submissions/submission-growth-workspace'
import { ExportResultsDialog } from '@/components/submissions/export-results-dialog'
import { BranchRail, DeckModal } from '@/components/submissions/submission-report-workspace'
import { SubmissionDetailDrawer } from '@/components/submissions/submission-detail'
import { useAdminResults } from '@/lib/evaluation/admin-results/use-admin-results'
import { adminResultsHeading } from '@/lib/evaluation/admin-results/read'
import { AdminResultsHeader } from './admin-results-header'
import { AddVersionModal } from './add-version-modal'
import { ReEvaluationModal } from './re-evaluation-modal'
import { RawDataModal } from './raw-data-modal'
import { EvaluationProgressDialog } from './evaluation-progress-dialog'

type Props = {
  actorId?: string
  deckId: string
  checking: boolean
  authorized: boolean
  autoGenerateRequested: boolean
}

export function AdminResultsScreen({ deckId, checking, authorized, autoGenerateRequested, actorId }: Props) {
  const router = useRouter()
  const [progressDismissed, setProgressDismissed] = useState(false)
  const {
    deck,
    versions,
    evaluations,
    loading,
    generating,
    reEvaluating,
    showReEvaluation,
    evaluationProfiles,
    selectedReEvaluationProfileId,
    reuseReEvaluationJudges,
    addingVersion,
    assignmentCount,
    pendingAiAssignmentCount,
    failedAssignments,
    selectedEvaluationId,
    showDeckPanel,
    showVersionsPanel,
    showAddVersion,
    showRawData,
    showExport,
    branchName,
    branchNotes,
    branchFile,
    selectedEvaluation,
    currentReportProfileId,
    selectedBranch,
    resultReports,
    versionInputRef,
    handleGenerateEvaluations,
    openReEvaluationModal,
    handleReEvaluate,
    handleResumeFailedEvaluations,
    exportToCSV,
    openAddVersionModal,
    handleAddVersion,
    setBranchName,
    setBranchNotes,
    setBranchFile,
    setShowAddVersion,
    setSelectedEvaluationId,
    setShowDeckPanel,
    setShowVersionsPanel,
    setShowRawData,
    setShowExport,
    setShowReEvaluation,
    setSelectedReEvaluationProfileId,
    setReuseReEvaluationJudges,
  } = useAdminResults({ deckId, authorized, autoGenerateRequested, navigate: url => router.push(url) })
  useEffect(() => {
    if (deck?.status !== 'evaluating') setProgressDismissed(false)
  }, [deck?.status])
  if (checking) return <PageLoader label="Checking access" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading results" />
  if (!deck) {
    return (
      <PageState kind="unavailable" title="Unable to open results" description="Deck not found."
        action={<Button asChild variant="outline"><Link href="/admin/submissions">Back to submissions</Link></Button>}
      />
    )
  }

  const { deckTitle, teamName, selectedVersionName, selectedReportModeLabel } = adminResultsHeading(deck, selectedEvaluation)

  return (
    <PageFrame width="wide">
      <AdminResultsHeader
        deck={deck}
        selectedBranch={selectedBranch}
        evaluations={evaluations}
        reEvaluating={reEvaluating}
        openAddVersionModal={openAddVersionModal}
        setShowDeckPanel={setShowDeckPanel}
        setShowVersionsPanel={setShowVersionsPanel}
        setShowRawData={setShowRawData}
        setShowExport={setShowExport}
        openReEvaluationModal={openReEvaluationModal}
        deckTitle={deckTitle}
        teamName={teamName}
        selectedVersionName={selectedVersionName}
        selectedReportModeLabel={selectedReportModeLabel}
      />

      <div className="space-y-5">

        {/* Generate evaluations panel */}
        {deck.status === 'assigned' && pendingAiAssignmentCount > 0 && (
          <Card className="rounded-[var(--radius-panel)]">
            <CardContent className="p-5">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-semibold">Generate evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-muted-foreground">
                    {pendingAiAssignmentCount} pending AI assignment{pendingAiAssignmentCount !== 1 ? 's' : ''} ready to run.
                  </p>
                </div>
                <Button
                  onClick={handleGenerateEvaluations}
                  disabled={generating}
                  className="shrink-0"
                >
                  <RefreshCw className={generating ? 'size-4 animate-spin' : 'size-4'} />
                  {generating ? 'Generating...' : `Generate ${pendingAiAssignmentCount} evaluation${pendingAiAssignmentCount !== 1 ? 's' : ''}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluating spinner */}
        {deck.status === 'evaluating' && (
          <Card className="rounded-[var(--radius-panel)]">
            <CardContent className="flex items-center gap-4 p-5" role="status" aria-live="polite">
              <div className="grid size-10 animate-spin place-items-center rounded-full border-2 border-primary border-t-transparent" />
              <div>
                <h2 className="text-base font-semibold">Evaluations in progress</h2>
                <div className="text-sm font-semibold text-muted-foreground">This usually takes a few minutes. Page refreshes automatically.</div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Failed — no assignments */}
        {deck.status === 'failed' && assignmentCount === 0 && (
          <Card className="rounded-[var(--radius-panel)] border-destructive/25 bg-danger-surface">
            <CardContent className="p-5">
              <h2 className="text-base font-semibold text-destructive">Text extraction failed</h2>
              <p className="mt-1 text-sm font-semibold text-destructive">
                {deck.extracted_text || 'Could not extract text from the PDF. Please upload a text-based PDF.'}
              </p>
              <Button asChild className="mt-4" variant="outline"><Link href="/admin/upload">Upload new PDF</Link></Button>
            </CardContent>
          </Card>
        )}

        {/* Failed — partial run */}
        {deck.status === 'failed' && assignmentCount > 0 && (
          <Card className="rounded-[var(--radius-panel)] border-warning-foreground/25 bg-warning">
            <CardContent className="p-5">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-warning-foreground">Evaluation run incomplete</h2>
                  <p className="mt-1 text-sm font-semibold text-warning-foreground">
                    {failedAssignments.length} failed · {evaluations.length} completed
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  className="shrink-0"
                  variant="outline"
                >
                  <RefreshCw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
                  {reEvaluating ? 'Resuming...' : 'Resume failed only'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluation workspace */}
        {!actorId && evaluations.length > 0 && (
          <EvaluationResultsView
            reports={resultReports}
            selectedReportId={selectedEvaluation?.evaluation_id || selectedEvaluationId}
            onReportSelect={setSelectedEvaluationId}
          />
        )}

        {actorId ? <SubmissionGrowthWorkspace key={`${actorId}:${deck.deck_id}`} actorId={actorId} versionId={deck.deck_id}
          reports={resultReports} selectedReportId={selectedEvaluation?.evaluation_id || selectedEvaluationId}
          onReportSelect={setSelectedEvaluationId} materialUrl={deck.file_url} /> : null}

        {/* No evaluations yet */}
        {evaluations.length === 0 && deck.status !== 'assigned' && deck.status !== 'evaluating' && deck.status !== 'failed' && (
          <Card className="rounded-[var(--radius-panel)]">
            <CardContent className="p-8">
              <h2 className="text-2xl font-semibold">Evaluation report</h2>
              <p className="mt-2 text-sm font-semibold text-muted-foreground">
                No evaluations have been generated yet. Assign judges then generate evaluations.
              </p>
              <Button asChild className="mt-5"><Link href={`/admin/decks/${deckId}/assign`}>Assign judges</Link></Button>
            </CardContent>
          </Card>
        )}

        {/* Failed assignments */}
        {failedAssignments.length > 0 && (
          <Card className="rounded-[var(--radius-panel)]">
            <CardContent className="p-5">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center pb-4 border-b border-border">
                <div>
                  <h2 className="text-xl font-semibold text-destructive">Failed evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-muted-foreground">
                    {failedAssignments.length} assignment{failedAssignments.length !== 1 ? 's' : ''} did not complete.
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  variant="outline"
                  className="shrink-0"
                >
                  <RefreshCw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
                  {reEvaluating ? 'Resuming...' : 'Resume failed'}
                </Button>
              </div>
              <div className="mt-4 space-y-2">
                {failedAssignments.map((assignment) => (
                  <div
                    key={assignment.assignment_id}
                    className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center rounded-[var(--radius-card)] bg-danger-surface px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-destructive">
                        {assignment.judges?.name || 'Unknown judge'}
                      </div>
                      {(assignment.judges?.title || assignment.judges?.firm) && (
                        <div className="mt-0.5 text-xs font-semibold text-destructive/70">
                          {[assignment.judges?.title, assignment.judges?.firm].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <Badge variant="outline" className="shrink-0 border-destructive/25 bg-card font-semibold text-destructive">
                      Failed
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Assign judges CTA if no assignments at all */}
        {assignmentCount === 0 && deck.status === 'uploaded' && (
          <Card className="rounded-[var(--radius-panel)]">
            <CardContent className="grid gap-4 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <h2 className="text-xl font-semibold">No judges assigned</h2>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  Assign judges to this deck to begin the evaluation process.
                </p>
              </div>
              <Button asChild><Link href={`/admin/decks/${deckId}/assign`}><UsersRound className="size-4" />Assign judges</Link></Button>
            </CardContent>
          </Card>
        )}
      </div>

      {showDeckPanel ? (
        <DeckModal branch={selectedBranch} onClose={() => setShowDeckPanel(false)} />
      ) : null}

      {showVersionsPanel ? (
        <SubmissionDetailDrawer title="Versions" onClose={() => setShowVersionsPanel(false)}>
          <BranchRail
            branches={versions}
            selectedBranchId={deck.deck_id}
            onSelect={(branchId) => {
              setShowVersionsPanel(false)
              if (branchId !== deck.deck_id) router.push(`/admin/decks/${branchId}/results`)
            }}
          />
        </SubmissionDetailDrawer>
      ) : null}

      {showAddVersion ? (
        <AddVersionModal
          branchName={branchName}
          branchNotes={branchNotes}
          branchFile={branchFile}
          inputRef={versionInputRef}
          adding={addingVersion}
          onNameChange={setBranchName}
          onNotesChange={setBranchNotes}
          onFileChange={setBranchFile}
          onCancel={() => setShowAddVersion(false)}
          onSubmit={handleAddVersion}
        />
      ) : null}

      {showReEvaluation ? (
        <ReEvaluationModal
          profiles={evaluationProfiles}
          selectedProfileId={selectedReEvaluationProfileId}
          currentProfileId={currentReportProfileId}
          starting={reEvaluating}
          reuseJudges={reuseReEvaluationJudges}
          onProfileChange={setSelectedReEvaluationProfileId}
          onReuseJudgesChange={setReuseReEvaluationJudges}
          onCancel={() => setShowReEvaluation(false)}
          onStart={handleReEvaluate}
        />
      ) : null}

      {showExport ? (
        <ExportResultsDialog
          report={{ title: deckTitle, versionName: selectedVersionName, teamName: deck.cohorts?.name, reports: resultReports }}
          onExportCsv={exportToCSV}
          onClose={() => setShowExport(false)}
        />
      ) : null}

      {showRawData ? (
        <RawDataModal
          deck={deck}
          versions={versions}
          reports={resultReports}
          evaluations={evaluations}
          onClose={() => setShowRawData(false)}
        />
      ) : null}

      {deck.status === 'evaluating' && !progressDismissed ? (
        <EvaluationProgressDialog versionLabel={selectedVersionName} onClose={() => setProgressDismissed(true)} />
      ) : null}
    </PageFrame>
  )
}
