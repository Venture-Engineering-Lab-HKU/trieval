'use client'

import { DeferredChart } from '@/components/ui/deferred-chart'
import { AnalyticsChartPanel, AnalyticsEmptyChart } from '../analytics-shell'
import { AnalyticsDataTable } from './analytics-data-table'
import type { PlatformAnalyticsData } from '@/lib/workspace/analytics/platform-analytics-contracts'

const loadScoreTrendPlot = () => import('./platform-analytics-plots').then(module => ({ default: module.ScoreTrendPlot }))
const loadCriteriaPlot = () => import('./platform-analytics-plots').then(module => ({ default: module.CriteriaPlot }))
const loadJudgeUtilizationPlot = () => import('./platform-analytics-plots').then(module => ({ default: module.JudgeUtilizationPlot }))
const loadDecisionPlot = () => import('./platform-analytics-plots').then(module => ({ default: module.DecisionPlot }))
const loadJobModePlot = () => import('./platform-analytics-plots').then(module => ({ default: module.JobModePlot }))

export function PlatformAnalyticsCharts({ data, cohortFiltered }: { data: PlatformAnalyticsData; cohortFiltered: boolean }) {
  const criteria = data.criteriaPerformance.slice(0, 8)
  const judges = data.judgeUtilization.slice(0, 8)
  const reviewerScope = cohortFiltered ? 'Selected time range and selected team.' : 'Selected time range across all visible teams.'
  return <>
    <div className="grid min-w-0 gap-5 @5xl:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
      <AnalyticsChartPanel title="Score trend" subtitle={`Selected report scope; latest 14 observed timestamp date prefixes. Verified scale: 0–${data.scoreScaleMax ?? 'unknown'}.`}>
        {data.scoreTrend.length === 0 ? <AnalyticsEmptyChart /> : <div className="space-y-4">
          <DeferredChart load={loadScoreTrendPlot} chartProps={{ data: data.scoreTrend, scoreMax: data.scoreScaleMax }} label="Score trend" className="h-[300px]" />
          <AnalyticsDataTable caption="Score trend" columns={['Date (MM-DD)', 'Average score', 'Reports']} rows={data.scoreTrend.map(point => [point.date, point.avgScore, point.reports])} />
        </div>}
      </AnalyticsChartPanel>
      <AnalyticsChartPanel title="Criteria performance" subtitle={`${reviewerScope} Highest eight criteria; verified scale: 0–${data.reviewerScoreScaleMax ?? 'unknown'}.`}>
        {criteria.length === 0 ? <AnalyticsEmptyChart /> : <div className="space-y-4">
          <DeferredChart load={loadCriteriaPlot} chartProps={{ data: criteria, scoreMax: data.reviewerScoreScaleMax }} label="Criteria performance" className="h-[300px]" />
          <AnalyticsDataTable caption="Criteria performance" columns={['Criterion', 'Average score']} rows={criteria.map(item => [item.criterion, item.average])} />
        </div>}
      </AnalyticsChartPanel>
    </div>
    <div className="grid min-w-0 gap-5 @5xl:grid-cols-2">
      <AnalyticsChartPanel title="Judge utilization" subtitle={`${reviewerScope} Eight most-used judges; system/custom type is listed below.`}>
        {judges.length === 0 ? <AnalyticsEmptyChart /> : <div className="space-y-4">
          <DeferredChart load={loadJudgeUtilizationPlot} chartProps={{ data: judges }} label="Judge utilization" className="h-[280px]" />
          <AnalyticsDataTable caption="Judge utilization" columns={['Judge', 'Type', 'Evaluations', 'Average score']} rows={judges.map(judge => [judge.name, judge.isCustom ? 'Custom' : 'System', judge.evaluations, judge.avgScore])} />
        </div>}
      </AnalyticsChartPanel>
      <AnalyticsChartPanel title="Decision breakdown" subtitle="Decision counts from reports in the selected report scope.">
        {data.decisionBreakdown.length === 0 ? <AnalyticsEmptyChart /> : <div className="space-y-4">
          <DeferredChart load={loadDecisionPlot} chartProps={{ data: data.decisionBreakdown }} label="Decision breakdown" className="h-[280px]" />
          <AnalyticsDataTable caption="Decision breakdown" columns={['Decision', 'Reports']} rows={data.decisionBreakdown.map(item => [item.label, item.count])} />
        </div>}
      </AnalyticsChartPanel>
    </div>
  </>
}

export function PlatformJobModeChart({ modes }: { modes: PlatformAnalyticsData['jobModes'] }) {
  if (!modes.length) return null
  return <AnalyticsChartPanel title="Jobs by evaluation mode" subtitle="Returned job modes in the selected time range and team scope.">
    <div className="space-y-4"><DeferredChart load={loadJobModePlot} chartProps={{ data: modes }} label="Jobs by evaluation mode" className="h-[200px]" />
      <AnalyticsDataTable caption="Jobs by evaluation mode" columns={['Mode', 'Jobs']} rows={modes.map(mode => [mode.mode, mode.count])} />
    </div>
  </AnalyticsChartPanel>
}
