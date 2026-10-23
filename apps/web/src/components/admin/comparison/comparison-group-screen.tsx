'use client'

import Link from 'next/link'
import { Activity, BarChart3, FileDown, FileText, Gauge, ListChecks, PlayCircle, RefreshCw, UploadCloud, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { ReportPageHeader } from '@/components/submissions/report-page-header'
import { PageLoader } from '@/components/layout/page-loader'
import { useComparisonGroup } from '@/lib/workspace/comparison/use-comparison-group'
import { formatPanelMode, formatScore } from '@/lib/workspace/comparison/read'
import { MetricCard, StatusPill } from './workspace-ui'
import { GroupAnalytics } from './group-analytics'
import { SubmissionCard } from './submission-card'
import { PanelSummary } from './panel-summary'
import { AddPdfModal } from './add-pdf-modal'
import { JudgePanelModal } from './judge-panel-modal'
import { ExportModal } from './export-modal'
import { DeckResultsDrawer } from './deck-results-drawer'
import { PdfPreviewModal } from './pdf-preview-modal'
import { CategoryRanking } from './category-ranking'

export function ComparisonGroupScreen({groupId, checking, authorized}: {groupId: string; checking: boolean; authorized: boolean}) {
  const {
    loading,
    runningMode,
    exportingType,
    payload,
    availableJudges,
    selectedJudgeIds,
    uploadQueue,
    defaultTeamName,
    uploadingDecks,
    showAddPdfPanel,
    showJudgePanel,
    showExportPanel,
    previewDeck,
    resultDeck,
    resultDetailsByDeck,
    loadingResultDeckId,
    fileInputRef,
    derived,
    currentJudgeIds,
    judgeSelectionChanged,
    runLocked,
    canRunReady,
    canRetryFailed,
    canRerunAll,
    queueSummary,
    loadGroup,
    handleRun,
    handleExport,
    openDeckResults,
    toggleJudge,
    handleDragOver,
    handleDrop,
    handleFiles,
    updateQueueItem,
    removeQueueItem,
    clearQueue,
    handleUploadExtraDecks,
    setDefaultTeamName,
    setShowAddPdfPanel,
    setShowJudgePanel,
    setShowExportPanel,
    setPreviewDeck,
    setResultDeck,
    setSelectedJudgeIds,
  } = useComparisonGroup({groupId, authorized})
  if (checking) {
    return <PageLoader label="Opening review group" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading review group" />
  }

  if (!payload) return <PageState kind="unavailable" title="Review group unavailable" description="The group could not be opened. It may be unavailable or your access may have changed." action={<><Button variant="outline" onClick={() => void loadGroup()}>Retry loading group</Button><Button asChild variant="outline"><Link href="/admin/comparison-groups">Back to groups</Link></Button></>} />

  return (
    <PageFrame width="wide">
      <div className="@container min-w-0 space-y-6">
        <ReportPageHeader title={payload.group.name} backHref="/admin/comparison-groups" backLabel="Back to groups"
          description="Compare PDFs, inspect scoring patterns, and run batch evaluations from one workspace."
          metadata={<><StatusPill status={payload.group.status} /><Badge variant="outline">{payload.group.track}</Badge><Badge variant="outline">{formatPanelMode(payload.group.judge_assignment_mode)}</Badge></>}
          actions={<div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setShowExportPanel(true)} className="h-12 rounded-full px-5 font-semibold">
                <FileDown className="size-4" />
                Export
              </Button>
              <Button variant="outline" onClick={() => setShowAddPdfPanel(true)} className="h-12 rounded-full px-5 font-semibold">
                <UploadCloud className="size-4" />
                Add PDFs
              </Button>
              {payload.group.judge_assignment_mode === 'fixed' ? (
                <Button variant="outline" onClick={() => setShowJudgePanel(true)} className="h-12 rounded-full px-5 font-semibold">
                  <Users className="size-4" />
                  Manage judges
                </Button>
              ) : null}
              <Button
                onClick={() => handleRun('pending')}
                disabled={!canRunReady}
                className="h-12 rounded-full px-5 font-semibold"
              >
                <PlayCircle className="size-4" />
                {runningMode === 'pending' ? 'Starting' : 'Run ready'}
              </Button>
            </div>}>
          <div className="mt-6 grid gap-3 grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-6">
            <MetricCard label="PDFs" value={derived.pdfDecks.length} icon={<FileText className="size-4" />} />
            <MetricCard label="Reviewed" value={`${derived.reviewedDecks}/${derived.pdfDecks.length}`} icon={<ListChecks className="size-4" />} />
            <MetricCard label="Assessments" value={payload.totals.total_evaluations} icon={<BarChart3 className="size-4" />} />
            <MetricCard label="Average" value={formatScore(derived.avgScore)} icon={<Gauge className="size-4" />} />
            <MetricCard label="Pass rate" value={`${derived.passVoteRate}%`} icon={<Activity className="size-4" />} />
            <MetricCard label="Failed" value={derived.failedDecks} icon={<RefreshCw className="size-4" />} />
          </div>
        </ReportPageHeader>

        <CategoryRanking key={groupId} rankings={payload.category_rankings || []} totalPdfs={derived.pdfDecks.length} onResults={deckId => {
          const deck = payload.decks.find(row => row.deck_id === deckId)
          if (deck) void openDeckResults(deck)
        }} />

        <GroupAnalytics derived={derived} />

        <Card className="rounded-[var(--radius-panel)] border-border bg-card">
          <CardContent className="p-6 md:p-8">
            <div className="flex flex-col gap-4 @5xl:flex-row @5xl:items-center @5xl:justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-normal">Submission comparison</h2>
                <p className="mt-2 text-sm font-semibold text-muted-foreground">
                  Compact rows for scanning. Results open in-place when a deck needs inspection.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                {derived.failedDecks > 0 ? (
                  <Button variant="outline" onClick={() => handleRun('failed')} disabled={!canRetryFailed} className="h-12 rounded-full px-5 font-semibold">
                    <RefreshCw className="size-4" />
                    {runningMode === 'failed' ? 'Starting' : 'Retry failed'}
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => handleRun('all')} disabled={!canRerunAll} className="h-12 rounded-full px-5 font-semibold">
                  <RefreshCw className="size-4" />
                  {runningMode === 'all' ? 'Starting' : 'Re-evaluate all'}
                </Button>
                <Button onClick={() => setShowAddPdfPanel(true)} className="h-12 rounded-full px-5 font-semibold">
                  <UploadCloud className="size-4" />
                  Add PDFs
                </Button>
              </div>
            </div>

            <div className="mt-7 space-y-3">
              {derived.rankedDecks.length === 0 ? (
                <div className="rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 px-6 py-14 text-center">
                  <div className="mx-auto grid size-14 place-items-center rounded-full bg-success-surface text-success">
                    <FileText className="size-7" />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold">No PDFs in this group</h3>
                  <p className="mt-2 text-sm font-semibold text-muted-foreground">
                    Add PDFs before running evaluations.
                  </p>
                  <Button onClick={() => setShowAddPdfPanel(true)} className="mt-6 rounded-full px-6 font-semibold">
                    Add PDFs
                  </Button>
                </div>
              ) : (
                derived.rankedDecks.map((deck) => (
                  <SubmissionCard
                    key={deck.deck_id}
                    deck={deck}
                    onPreview={() => setPreviewDeck(deck)}
                    onResults={() => openDeckResults(deck)}
                  />
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <PanelSummary
          payload={payload}
          availableJudges={availableJudges}
          onManage={() => setShowJudgePanel(true)}
        />
      </div>

      {showAddPdfPanel ? (
        <AddPdfModal
          queue={uploadQueue}
          queueSummary={queueSummary}
          defaultTeamName={defaultTeamName}
          inputRef={fileInputRef}
          uploading={uploadingDecks}
          onDefaultTeamNameChange={setDefaultTeamName}
          onChooseFiles={() => fileInputRef.current?.click()}
          onFiles={handleFiles}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onQueueItemChange={updateQueueItem}
          onRemove={removeQueueItem}
          onClear={clearQueue}
          onSubmit={handleUploadExtraDecks}
          onClose={() => setShowAddPdfPanel(false)}
        />
      ) : null}

      {showJudgePanel && payload.group.judge_assignment_mode === 'fixed' ? (
        <JudgePanelModal
          currentJudges={payload.judges}
          availableJudges={availableJudges}
          selectedJudgeIds={selectedJudgeIds}
          judgeSelectionChanged={judgeSelectionChanged}
          running={runningMode === 'all'}
          runLocked={runLocked}
          onToggleJudge={toggleJudge}
          onSelectAll={() => setSelectedJudgeIds(availableJudges.map((judge) => judge.judge_id))}
          onReset={() => setSelectedJudgeIds(currentJudgeIds)}
          onClear={() => setSelectedJudgeIds([])}
          onApply={async () => {
            await handleRun('all', selectedJudgeIds)
            setShowJudgePanel(false)
          }}
          onClose={() => setShowJudgePanel(false)}
        />
      ) : null}

      {showExportPanel ? (
        <ExportModal
          exportingType={exportingType}
          onExport={handleExport}
          onClose={() => setShowExportPanel(false)}
        />
      ) : null}

      {resultDeck ? (
        <DeckResultsDrawer
          deck={resultDeck}
          details={resultDetailsByDeck[resultDeck.deck_id]}
          loading={loadingResultDeckId === resultDeck.deck_id}
          onClose={() => setResultDeck(null)}
          onPreview={() => setPreviewDeck(resultDeck)}
          onRetry={() => openDeckResults(resultDeck)}
        />
      ) : null}

      {previewDeck ? (
        <PdfPreviewModal deck={previewDeck} onClose={() => setPreviewDeck(null)} />
      ) : null}
    </PageFrame>
  )
}
