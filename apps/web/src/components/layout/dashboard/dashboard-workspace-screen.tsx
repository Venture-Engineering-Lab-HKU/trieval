import type { ReactNode } from 'react'
import Link from 'next/link'
import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { DataList, DataListItem, DataListItems } from '@/components/ui/data-list'
import { dashboardSourceLabels, type DashboardData, type DashboardRead, type DashboardReads, type DashboardSource } from '@/lib/workspace/dashboard/dashboard-contracts'
import { dashboardScore, dashboardScoreSeries, dashboardStatusSeries, dashboardSubmissionDetail, formatDate, modeLabel, reviewActionLabel, teamNameFromReview, type summarizeDashboard } from '@/lib/workspace/dashboard/dashboard-model'
import { DashboardChartPanel, DashboardHorizontalBars, DashboardStat, DashboardVerticalBars, DashboardWorkItem } from './dashboard-cards'

type Props = {
  data: DashboardData
  reads: DashboardReads
  stats: ReturnType<typeof summarizeDashboard>
  onRetrySource: (source: DashboardSource) => void
  onAskScout: () => void
  scout: ReactNode
}

function ReadFeedback({ source, read, onRetry, children }: {
  source: DashboardSource; read: DashboardRead<unknown>; onRetry: (source: DashboardSource) => void; children?: ReactNode
}) {
  if (read.state === 'ready') return children
  const label = dashboardSourceLabels[source]
  if (read.state === 'not-requested') return <p className="break-words text-xs leading-5 text-muted-foreground">Recent team activity is available to team administrators.</p>
  return <ContentState kind={read.state} title={`${label} ${read.state === 'loading' ? 'loading' : 'unavailable'}`}
    description={read.state === 'loading' ? `Loading ${label.toLowerCase()}.` : read.error || `Could not load ${label.toLowerCase()}.`}
    action={read.state === 'unavailable' ? <Button type="button" variant="outline" size="sm" onClick={() => onRetry(source)} aria-label={`Try again: ${label}`}>Try again</Button> : undefined} />
}

function countValue(read: DashboardRead<unknown>, value: number) {
  return read.state === 'ready' ? value : read.state === 'loading' ? 'Loading' : 'Unavailable'
}

export function DashboardWorkspaceScreen({ data, reads, stats, onRetrySource, onAskScout, scout }: Props) {
  const scoreRows = dashboardScoreSeries(data)
  const statusRows = dashboardStatusSeries(data)
  const averageScore = scoreRows.length ? scoreRows.reduce((sum, row) => sum + row.value, 0) / scoreRows.length : null
  const teamsReady = reads.managedTeams.state === 'ready' && reads.memberships.state === 'ready'
  const hasTeamAccess = data.managedTeams.length > 0 || data.memberships.length > 0
  const recentTeamActivity = data.analytics?.recentActivity.slice(0, 3) || []
  const visibleReviews = data.reviews.slice(0, 3)
  const visibleRequests = data.pendingRequests.slice(0, Math.max(0, 3 - visibleReviews.length))

  return (
    <PageFrame width="wide" className="xl:h-[100dvh] xl:overflow-hidden" contentClassName="space-y-4 xl:grid xl:h-full xl:grid-rows-[auto_auto_minmax(0,1fr)_13.375rem] xl:gap-4 xl:space-y-0">
      <PageHeader variant="plain" title="Workspace" actions={<Button type="button" variant="outline" onClick={onAskScout} className="h-10 rounded-xl px-3.5 text-sm font-bold"><MessageCircle className="size-4" />Ask Scout</Button>} />

      <dl className="grid min-w-0 grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card sm:grid-cols-4 sm:divide-y-0">
        <DashboardStat label="Average score" value={reads.submissions.state === 'ready' ? averageScore === null ? '—' : averageScore.toFixed(1) : countValue(reads.submissions, 0)} suffix={averageScore === null ? undefined : 'avg'} />
        <DashboardStat label="Reports ready" value={countValue(reads.submissions, stats.reports)} />
        <DashboardStat label="Reviews due" value={countValue(reads.reviews, stats.openReviews)} />
        <DashboardStat label="Teams" value={teamsReady ? data.managedTeams.length + data.memberships.length : reads.managedTeams.state === 'loading' || reads.memberships.state === 'loading' ? 'Loading' : 'Unavailable'} />
      </dl>

      {reads.submissions.state === 'ready' ? <div className="grid min-h-[22rem] min-w-0 gap-4 lg:grid-cols-2 xl:min-h-0">
        <DashboardChartPanel title="Average score by month"><DashboardVerticalBars rows={scoreRows} /></DashboardChartPanel>
        <DashboardChartPanel title="Submission status"><DashboardHorizontalBars rows={statusRows} /></DashboardChartPanel>
      </div> : <DashboardChartPanel title="Submission insights"><ReadFeedback source="submissions" read={reads.submissions} onRetry={onRetrySource} /></DashboardChartPanel>}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2 xl:min-h-0">
        <DataList className="min-h-56 xl:min-h-0">
          <div className="flex min-h-12 items-center justify-between gap-4 px-[1.375rem] pt-1"><h2 className="text-base font-extrabold">Needs you</h2><Button asChild variant="link" size="sm" className="h-auto p-0 text-xs font-bold text-primary-foreground"><Link href="/user/reviews">All reviews</Link></Button></div>
          <ReadFeedback source="reviews" read={reads.reviews} onRetry={onRetrySource}>
            {data.reviews.length ? <DataListItems label="Assigned reviews">{visibleReviews.map(review => <DataListItem key={review.assignment_id}><DashboardWorkItem href={`/user/reviews/${review.assignment_id}`} title={teamNameFromReview(review)} detail={`${review.panel_name || 'Human panel'} / ${formatDate(review.assigned_at)}`} status={reviewActionLabel(review.status)} /></DataListItem>)}</DataListItems>
              : <ContentState kind="empty" title="No review assignments" description="Assigned reviews will appear here." />}
          </ReadFeedback>
          <ReadFeedback source="pendingRequests" read={reads.pendingRequests} onRetry={onRetrySource}>
            {visibleRequests.map(request => <div key={request.request_id} className="px-2.5"><DashboardWorkItem href="/user/human-review" title={request.panel_name || 'Review request'} detail={formatDate(request.requested_at)} status={request.status} /></div>)}
          </ReadFeedback>
        </DataList>

        <DataList className="min-h-56 xl:min-h-0">
          <div className="flex min-h-12 items-center justify-between gap-4 px-[1.375rem] pt-1"><h2 className="text-base font-extrabold">Latest results</h2><Button asChild variant="link" size="sm" className="h-auto p-0 text-xs font-bold text-primary-foreground"><Link href="/user/submissions">All submissions</Link></Button></div>
          {reads.submissions.state === 'ready' ? data.submissions.length ? <DataListItems label="Recent submissions">{data.submissions.slice(0, 3).map(submission => <DataListItem key={submission.submission_id}><DashboardWorkItem href={`/user/submissions/${submission.submission_id}`} title={submission.title} detail={dashboardSubmissionDetail(submission)} status={submission.latest_score === null ? 'Not scored' : dashboardScore(submission.latest_score).toFixed(1)} tone={submission.latest_score === null ? 'default' : 'success'} /></DataListItem>)}</DataListItems>
            : <ContentState kind="empty" title="No submissions yet" description="Add material to begin an evaluation." action={<Button asChild size="sm"><Link href="/user/new-submission">New submission</Link></Button>} /> : null}
          <ReadFeedback source="analytics" read={reads.analytics} onRetry={onRetrySource}>
            {recentTeamActivity.length ? <DataListItems label="Recent team activity">{recentTeamActivity.map(item => <DataListItem key={item.deck_id}><DashboardWorkItem href={`/user/team-submissions/${item.deck_id}`} title={item.team_name} detail={`${item.version || 'Version'} · ${formatDate(item.created_at)}`} status={item.status} /></DataListItem>)}</DataListItems> : null}
          </ReadFeedback>
        </DataList>
      </div>

      <section className="sr-only" aria-label="Team access status">
        <h2>Teams</h2><h2>Team operations</h2>
        <ReadFeedback source="managedTeams" read={reads.managedTeams} onRetry={onRetrySource}><ul aria-label="Managed teams">{data.managedTeams.map(team => <li key={team.cohort_id}><Link href={`/user/teams/${team.cohort_id}`}>{team.name}</Link> · {team.member_count ?? '—'} members / {modeLabel(team)}</li>)}</ul></ReadFeedback>
        <ReadFeedback source="memberships" read={reads.memberships} onRetry={onRetrySource}>{!data.managedTeams.length ? <ul aria-label="Team memberships">{data.memberships.slice(0, 3).map(team => <li key={team.team_id}><Link href="/user/new-submission">{team.name}</Link> · {modeLabel(team)}</li>)}</ul> : null}</ReadFeedback>
        {teamsReady && !hasTeamAccess ? <span>No team context yet</span> : null}
        {reads.analytics.state === 'ready' && recentTeamActivity.length === 0 ? <span>No recent completed activity</span> : null}
      </section>
      {scout}
    </PageFrame>
  )
}
