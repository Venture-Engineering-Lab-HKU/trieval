'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

import { ArrowUpRight, X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { ContentState } from '@/components/layout/content-state'
import { DeferredChart } from '@/components/ui/deferred-chart'
import { ChartDataTable } from './chart-data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { DeckRow, DeckResultDetails } from '@/lib/workspace/comparison/contracts'
import { compactLabel, formatScore } from '@/lib/workspace/comparison/read'
import { EmptyChart, StatusPill } from './workspace-ui'
import { OverallDeckScorePanel, ReportGraphPanel, EvaluationReportWorkspace } from './reviewer-report'

const loadReviewerScores = () => import('./deck-results-plots').then(module => ({ default: module.ReviewerScoresPlot }))
const loadReviewerDecisions = () => import('./deck-results-plots').then(module => ({ default: module.ReviewerDecisionsPlot }))

const NO_EVALUATIONS: NonNullable<DeckResultDetails['evaluations']> = []

export function DeckResultsDrawer({
  deck,
  details,
  loading,
  onClose,
  onPreview,
  onRetry,
}: {
  deck: DeckRow
  details?: DeckResultDetails
  loading: boolean
  onClose: () => void
  onRetry?: () => void
  onPreview: () => void
}) {
  const evaluations = details?.evaluations || NO_EVALUATIONS
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const selectedEvaluation = evaluations.find((evaluation) => evaluation.id === selectedEvaluationId) || evaluations[0] || null
  const averageScore = evaluations.length > 0
    ? evaluations.reduce((sum, evaluation) => sum + evaluation.overallScore, 0) / evaluations.length
    : deck.average_score
  const passCount = evaluations.filter((evaluation) => evaluation.passFail).length
  const failCount = evaluations.length - passCount
  const reviewerScoreData = evaluations.map((evaluation) => ({
    name: compactLabel(evaluation.judgeName, 18),
    fullName: evaluation.judgeName,
    score: Number(evaluation.overallScore.toFixed(1)),
  }))
  const decisionData = [
    { name: 'Recommended', value: passCount, color: 'var(--primary)' },
    { name: 'Review', value: failCount, color: 'var(--foreground)' },
  ].filter((item) => item.value > 0)

  useEffect(() => {
    if (evaluations.length === 0) {
      setSelectedEvaluationId(null)
      return
    }

    if (!selectedEvaluationId || !evaluations.some((evaluation) => evaluation.id === selectedEvaluationId)) {
      setSelectedEvaluationId(evaluations[0].id)
    }
  }, [evaluations, selectedEvaluationId])

  return (
    <Dialog label={`Results: ${deck.team_name || 'Untitled submission'}`} onClose={onClose} size="large">
      <section className="@container flex min-w-0 flex-col bg-card text-card-foreground">
        <div className="border-b border-border p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={deck.status} />
                {deck.rank ? (
                  <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[11px] font-semibold">
                    Summary rank #{deck.rank}
                  </Badge>
                ) : null}
              </div>
              <h2 className="mt-3 break-words text-lg font-semibold leading-tight">{deck.team_name || 'Untitled submission'}</h2>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">Report workspace with reviewer scores, criteria signals, and notes.</p>
            </div>
            <Button type="button" variant="outline" size="icon" onClick={onClose} aria-label="Close results"><X className="size-4" /></Button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onPreview} className="rounded-full font-semibold">
              Preview PDF
            </Button>
            <Button asChild variant="outline" size="sm" className="rounded-full font-semibold">
              <Link href={`/admin/decks/${deck.deck_id}/results`}>
                <ArrowUpRight className="size-4" />
                Full page
              </Link>
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <ContentState kind="loading" description="Loading results..." />
          ) : !details ? (
            <ContentState kind="unavailable" title="Reviewer results unavailable" description="The reviewer history could not be loaded. This does not mean no results exist." action={onRetry ? <Button variant="outline" onClick={onRetry}>Retry loading results</Button> : undefined} />
          ) : evaluations.length === 0 ? (
            <ContentState kind="empty" title="No reviewer results yet" description="Run evaluations or retry failed jobs, then reopen this panel to inspect judge feedback here." />
          ) : (
            <div className="space-y-5">
              <div className="grid min-w-0 gap-4 @3xl:grid-cols-2 @6xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
                <OverallDeckScorePanel
                  score={averageScore}
                  passCount={passCount}
                  failCount={failCount}
                  assignmentCount={details?.assignmentCount || evaluations.length}
                  failedCount={details?.failedCount || 0}
                />
                <ReportGraphPanel title="Reviewer scores" subtitle="Score spread across this deck's reviewer panel.">
                  <DeferredChart load={loadReviewerScores} chartProps={{ data: reviewerScoreData }} label="Reviewer scores" className="h-[220px]" />
                  <ChartDataTable caption="Reviewer scores" columns={['Reviewer', 'Score']} rows={reviewerScoreData.map(row => [row.fullName, row.score])} />
                </ReportGraphPanel>
                <ReportGraphPanel title="Decision mix" subtitle="Reviewer recommendation outcome.">
                  {decisionData.length > 0 ? (
                    <div className="grid gap-3">
                      <DeferredChart load={loadReviewerDecisions} chartProps={{ data: decisionData }} label="Reviewer decisions" className="h-[160px]" />
                      <div className="grid gap-2">
                        {decisionData.map((item) => (
                          <div key={item.name} className="flex items-center justify-between rounded-[var(--radius-control)] bg-card px-3 py-2">
                            <div className="flex items-center gap-2 text-sm font-semibold">
                              <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                              {item.name}
                            </div>
                            <div className="text-lg font-semibold">{item.value}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <EmptyChart label="No decisions yet." />
                  )}
                  <ChartDataTable caption="Reviewer decisions" columns={['Decision', 'Reviews']} rows={decisionData.map(row => [row.name, row.value])} />
                </ReportGraphPanel>
              </div>

              <div className="flex min-w-0 max-w-full flex-wrap gap-2" role="group" aria-label="Select reviewer report">
                {evaluations.map((evaluation, index) => {
                  const selected = selectedEvaluation?.id === evaluation.id
                  return (
                    <Button key={evaluation.id} type="button" variant={selected ? 'default' : 'outline'} aria-pressed={selected} onClick={() => setSelectedEvaluationId(evaluation.id)} className="h-auto min-h-11 max-w-full whitespace-normal break-words text-left">
                      {evaluation.judgeName || `Review ${index + 1}`}
                      <span className="ml-2 tabular-nums">
                        {formatScore(evaluation.overallScore)}
                      </span>
                    </Button>
                  )
                })}
              </div>

              {selectedEvaluation ? <EvaluationReportWorkspace evaluation={selectedEvaluation} /> : null}
            </div>
          )}
        </div>
      </section>
    </Dialog>
  )
}
