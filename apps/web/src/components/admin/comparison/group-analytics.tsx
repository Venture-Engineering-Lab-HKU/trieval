'use client'

import { DeferredChart } from '@/components/ui/deferred-chart'
import type { comparisonGroupAnalytics } from '@/lib/workspace/comparison/read'
import { ChartDataTable } from './chart-data-table'
import { ChartPanel, EmptyChart } from './workspace-ui'

const loadLeaderboardPlot = () => import('./group-analytics-plots').then(module => ({ default: module.LeaderboardPlot }))
const loadStatusMixPlot = () => import('./group-analytics-plots').then(module => ({ default: module.StatusMixPlot }))
const loadDecisionMixPlot = () => import('./group-analytics-plots').then(module => ({ default: module.DecisionMixPlot }))
const loadReviewerCoveragePlot = () => import('./group-analytics-plots').then(module => ({ default: module.ReviewerCoveragePlot }))
const loadScoreDistributionPlot = () => import('./group-analytics-plots').then(module => ({ default: module.ScoreDistributionPlot }))

export function GroupAnalytics({ derived }: { derived: ReturnType<typeof comparisonGroupAnalytics> }) {
  return (<>
        <div className="grid gap-5 @5xl:grid-cols-[minmax(0,1.38fr)_minmax(0,0.82fr)]">
          <ChartPanel title="Summary leaderboard" subtitle="Summary ranks use recommendation votes first, then average score. Category ranks are shown separately above.">
            {derived.scoreBarData.length > 0 ? (
              <DeferredChart load={loadLeaderboardPlot} chartProps={{ data: derived.scoreBarData }} label="Leaderboard" className="h-[360px]" />
            ) : (
              <EmptyChart label="Run evaluations to populate ranked scores." />
            )}
            <ChartDataTable caption="Leaderboard chart data (up to 12 scored PDFs)" columns={['Submission', 'Score', 'Rank', 'Pass rate']} rows={derived.scoreBarData.map(row => [row.fullName, row.score, row.rank ?? '—', row.passRate])} />
          </ChartPanel>

          <ChartPanel title="Batch status" subtitle="Readiness and report state across this group.">
            {derived.statusPieData.length > 0 ? (
              <div className="grid gap-4 @xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
                <DeferredChart load={loadStatusMixPlot} chartProps={{ data: derived.statusPieData }} label="Batch status" className="h-[220px]" />
                <div className="grid gap-2">
                  {derived.statusPieData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-[var(--radius-control)] bg-muted/40 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-semibold">{item.name}</span>
                      </div>
                      <span className="text-lg font-semibold">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyChart label="Add PDFs to see batch status." />
            )}
            <ChartDataTable caption="Batch status" columns={['Status', 'PDFs']} rows={derived.statusPieData.map(row => [row.name, row.value])} />
          </ChartPanel>
        </div>

        <div className="grid gap-5 @5xl:grid-cols-[minmax(0,0.74fr)_minmax(0,1.26fr)]">
          <ChartPanel title="Decision mix" subtitle="Total reviewer recommendations across evaluated PDFs.">
            {derived.decisionPieData.length > 0 ? (
              <div className="grid gap-4 @3xl:grid-cols-[minmax(0,0.5fr)_minmax(0,1fr)] xl:grid-cols-1">
                <DeferredChart load={loadDecisionMixPlot} chartProps={{ data: derived.decisionPieData }} label="Decision mix" className="h-[220px]" />
                <div className="grid gap-2">
                  {derived.decisionPieData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-[var(--radius-control)] bg-muted/40 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-semibold">{item.name}</span>
                      </div>
                      <span className="text-lg font-semibold">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyChart label="Reviewer decisions appear after evaluations finish." />
            )}
            <ChartDataTable caption="Decision mix" columns={['Decision', 'Votes']} rows={derived.decisionPieData.map(row => [row.name, row.value])} />
          </ChartPanel>

          <ChartPanel title="Reviewer coverage" subtitle="How many reviewer assessments each evaluated PDF has.">
            {derived.coverageBarData.length > 0 ? (
              <DeferredChart load={loadReviewerCoveragePlot} chartProps={{ data: derived.coverageBarData }} label="Reviewer coverage" className="h-[280px]" />
            ) : (
              <EmptyChart label="Reviewer coverage appears after evaluations finish." />
            )}
            <ChartDataTable caption="Reviewer coverage chart data (up to 12 evaluated PDFs)" columns={['Submission', 'Assessments']} rows={derived.coverageBarData.map(row => [row.fullName, row.evaluations])} />
          </ChartPanel>
        </div>

        <ChartPanel title="Score distribution" subtitle="A histogram of average deck scores, grouped into score bands.">
          {derived.scoreDistributionData.length > 0 ? (
            <DeferredChart load={loadScoreDistributionPlot} chartProps={{ data: derived.scoreDistributionData }} label="Score distribution" className="h-[260px]" />
          ) : (
            <EmptyChart label="Score distribution appears after the batch is scored." />
          )}
          <ChartDataTable caption="Score distribution" columns={['Score band', 'PDFs']} rows={derived.scoreDistributionData.map(row => [row.bucket, row.submissions])} />
          </ChartPanel>

  </>)
}
