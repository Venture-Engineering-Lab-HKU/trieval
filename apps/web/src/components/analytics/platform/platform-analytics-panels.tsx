import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import { AnalyticsChartPanel } from '../analytics-shell'
import { decisionLabel, formatScore } from '@/lib/workspace/analytics/platform-analytics-model'
import type { PlatformAnalyticsData } from '@/lib/workspace/analytics/platform-analytics-contracts'

function decisionTone(decision: string) {
  return decision === 'recommended' ? 'bg-success-surface text-success' : decision === 'partial' ? 'bg-warning text-warning-foreground' : 'bg-danger-surface text-destructive'
}
function statusTone(status: string) {
  return status === 'Completed' ? 'bg-success-surface text-success' : status === 'Failed' ? 'bg-danger-surface text-destructive' : status === 'Running' ? 'bg-warning text-warning-foreground' : 'bg-muted text-muted-foreground'
}

export function PlatformAnalyticsPanels({ data, cohortFiltered }: { data: PlatformAnalyticsData; cohortFiltered: boolean }) {
  return <>
    <div className="grid min-w-0 gap-5 @5xl:grid-cols-2">
      <AnalyticsChartPanel title="Recent reports" subtitle="Latest eight returned reports for the selected range and report scope.">
        {!data.recentReports.length ? <ContentState kind="empty" description="No reports in this range." /> : <ul aria-label="Recent reports" className="grid min-w-0 list-none gap-3">
          {data.recentReports.map(report => <li key={report.report_id} className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <h3 className="break-words font-semibold">{report.team_name}</h3>
            <dl className="mt-3 grid min-w-0 gap-3 @lg:grid-cols-3">
              <div className="min-w-0"><dt className="text-xs text-muted-foreground">Date</dt><dd className="mt-1 break-words text-sm">{new Date(report.created_at).toLocaleDateString()}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-muted-foreground">Score</dt><dd className="mt-1 text-lg font-semibold">{formatScore(report.average_score)}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-muted-foreground">Decision</dt><dd className="mt-1"><Badge variant="outline" className={`max-w-full whitespace-normal break-words ${decisionTone(report.decision)}`}>{decisionLabel(report.decision)}</Badge></dd></div>
            </dl>
          </li>)}
        </ul>}
      </AnalyticsChartPanel>
      <AnalyticsChartPanel title="Pipeline health" subtitle="Job counts for the selected range and team scope.">
        <div className="grid min-w-0 gap-6">
          <div><h3 className="text-sm font-semibold">By mode</h3>
            {!data.jobModes.length ? <p className="mt-3 text-sm text-muted-foreground">No jobs in this range.</p> : <dl className="mt-3 grid min-w-0 gap-2">
              {data.jobModes.map(mode => <div key={mode.mode} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3"><dt className="min-w-0 break-words text-sm font-semibold">{mode.mode}</dt><dd className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">{mode.count}</dd></div>)}
            </dl>}
          </div>
          <div><h3 className="text-sm font-semibold">By status</h3>
            {!data.jobStatuses.length ? <p className="mt-3 text-sm text-muted-foreground">No jobs in this range.</p> : <dl className="mt-3 grid min-w-0 gap-2">
              {data.jobStatuses.map(status => <div key={status.status} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3"><dt className="min-w-0 break-words text-sm font-semibold">{status.status}</dt><dd className={`rounded-full px-3 py-1 text-sm font-semibold ${statusTone(status.status)}`}>{status.count}</dd></div>)}
            </dl>}
          </div>
        </div>
      </AnalyticsChartPanel>
    </div>
    <AnalyticsChartPanel title="Judge performance" subtitle={cohortFiltered ? 'Top ten judges across visible teams for this time range, not filtered by the selected team.' : 'Top ten judges across visible teams for this time range.'}>
      <div role="region" aria-label="Judge performance table" tabIndex={0} className="min-w-0 overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Judge performance across visible teams in the selected time range</caption>
          <thead><tr className="border-b border-border">{['Judge', 'Type', 'Evaluations', 'Avg score'].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
          <tbody>{!data.judgeUtilization.length ? <tr><td colSpan={4} className="p-3 text-muted-foreground">No evaluations in this range.</td></tr> : data.judgeUtilization.map((judge, index) => <tr key={index} className="border-b border-border">
            <th scope="row" className="break-words p-3 font-semibold">{judge.name}</th><td className="p-3"><Badge variant="outline" className="whitespace-normal">{judge.isCustom ? 'Custom' : 'System'}</Badge></td><td className="p-3">{judge.evaluations}</td><td className="p-3">{formatScore(judge.avgScore)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </AnalyticsChartPanel>
  </>
}
