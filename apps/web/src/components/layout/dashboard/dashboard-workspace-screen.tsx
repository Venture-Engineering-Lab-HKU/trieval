import type { ReactNode } from 'react'
import Link from 'next/link'
import { ClipboardCheck, FileText, ListChecks, MessageCircle, Plus, UserCheck, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { UserPageHeaderStats } from '@/components/layout/user-page-header'
import { SubmissionCard, SubmissionsEmptyState, SubmissionsSection } from '@/components/submissions/submissions-overview'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { dashboardSourceLabels, type DashboardData, type DashboardRead, type DashboardReads, type DashboardSource } from '@/lib/workspace/dashboard/dashboard-contracts'
import { formatDate, modeLabel, reviewActionLabel, teamNameFromReview, type summarizeDashboard } from '@/lib/workspace/dashboard/dashboard-model'
import { DashboardNavigationCard, DashboardWorkItem } from './dashboard-cards'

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
  if (read.state === 'not-requested') return (
    <p className="break-words text-sm leading-6 text-muted-foreground">Recent team activity is available to team administrators.</p>
  )
  return <ContentState kind={read.state} title={`${label} ${read.state === 'loading' ? 'loading' : 'unavailable'}`}
    description={read.state === 'loading' ? `Loading ${label.toLowerCase()}.` : read.error || `Could not load ${label.toLowerCase()}.`}
    action={read.state === 'unavailable' ? <Button type="button" variant="outline" onClick={() => onRetry(source)} aria-label={`Try again: ${label}`}>Try again</Button> : undefined} />
}

function countValue(read: DashboardRead<unknown>, value: number) {
  return read.state === 'ready' ? value : read.state === 'loading' ? 'Loading' : 'Unavailable'
}

function DirectoryAction({ href, children }: { href: string; children: ReactNode }) {
  return <Button asChild variant="outline" className="hidden md:inline-flex"><Link href={href}>{children}</Link></Button>
}

export function DashboardWorkspaceScreen({ data, reads, stats, onRetrySource, onAskScout, scout }: Props) {
  const hasTeamAccess = data.managedTeams.length > 0 || data.memberships.length > 0
  const teamsReady = reads.managedTeams.state === 'ready' && reads.memberships.state === 'ready'
  const recentTeamActivity = data.analytics?.recentActivity.slice(0, 4) || []
  return (
    <PageFrame width="wide">
      <div className="@container">
      <PageHeader eyebrow="Workspace" title="Your evaluation workspace"
        description="Start a new submission, continue assigned reviews, or open a team from one clear starting point."
        actions={<>
          <Button asChild className="hidden md:inline-flex"><Link href="/user/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
          <Button type="button" variant="outline" onClick={onAskScout}><MessageCircle aria-hidden="true" className="size-4" />Ask Scout</Button>
        </>}>
        <UserPageHeaderStats columnsClassName="grid-cols-2 @3xl:grid-cols-4" items={[
          { label: 'Submissions', value: countValue(reads.submissions, data.submissions.length) },
          { label: 'Versions', value: countValue(reads.submissions, stats.versions) },
          { label: 'Reports ready', value: countValue(reads.submissions, stats.reports), tone: reads.submissions.state === 'ready' && stats.reports > 0 ? 'success' : 'default' },
          { label: 'Open reviews (latest 6)', value: countValue(reads.reviews, stats.openReviews), tone: reads.reviews.state === 'ready' && stats.openReviews > 0 ? 'success' : 'default' },
        ]} />
      </PageHeader>
      </div>

      <nav aria-label="Workspace shortcuts" className="@container hidden md:block">
        <h2 className="sr-only">Workspace shortcuts</h2>
        <ul className="grid min-w-0 list-none gap-4 @lg:grid-cols-2 @5xl:grid-cols-4">
          <li className="min-w-0"><DashboardNavigationCard title="Submissions" description="Track submitted materials, versions, reports, and evaluation progress." href="/user/submissions" icon={<FileText className="size-5" />} /></li>
          <li className="min-w-0"><DashboardNavigationCard title="Reviews" description="Open assigned human reviews, save drafts, and submit rubric-backed evaluations." href="/user/reviews" icon={<ClipboardCheck className="size-5" />} /></li>
          <li className="min-w-0"><DashboardNavigationCard title="Teams" description="Open team submissions, people, activity, and evaluation setup." href="/user/teams" icon={<UsersRound className="size-5" />} /></li>
          <li className="min-w-0"><DashboardNavigationCard title="Evaluation templates" description="Choose how materials are scored, reviewed, and explained." href="/user/evaluation-profiles" icon={<ListChecks className="size-5" />} /></li>
        </ul>
      </nav>

      <div className="@container">
        <div className="grid min-w-0 gap-5 @5xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <SubmissionsSection title="Recent submissions" actions={<DirectoryAction href="/user/submissions">View all</DirectoryAction>}>
            <ReadFeedback source="submissions" read={reads.submissions} onRetry={onRetrySource}>
              {data.submissions.length === 0 ? <SubmissionsEmptyState title="No submissions yet" description="Add independent or team materials to start an evaluation."
                action={<Button asChild className="hidden md:inline-flex"><Link href="/user/new-submission">New submission</Link></Button>} /> : (
                <ul aria-label="Recent submissions" className="grid min-w-0 list-none gap-4">
                  {data.submissions.slice(0, 4).map(submission => (
                    <li key={submission.submission_id} className="min-w-0"><SubmissionCard
                      href={`/user/submissions/${submission.submission_id}`} title={submission.title} track={submission.track}
                      versionCount={submission.branches.length} latestVersionLabel={submission.branches[submission.branches.length - 1]?.branch_name}
                      statusLabel={formatBranchStatus(submission.latest_status)} scoreLabel={submission.latest_score === null ? 'Not scored' : submission.latest_score.toFixed(2)}
                      updatedAt={new Date(submission.updated_at).toLocaleDateString()} /></li>
                  ))}
                </ul>
              )}
            </ReadFeedback>
          </SubmissionsSection>
          <SubmissionsSection title="Assigned reviews" description="Manual reviews assigned directly to you. Showing up to four of the latest six assignments."
            actions={<DirectoryAction href="/user/reviews">Open queue</DirectoryAction>}>
            <ReadFeedback source="reviews" read={reads.reviews} onRetry={onRetrySource}>
              {data.reviews.length === 0 ? <SubmissionsEmptyState title="No review assignments" description="Assigned reviews will appear here when materials are routed to you." /> : (
                <ul aria-label="Assigned reviews" className="grid min-w-0 list-none gap-3">
                  {data.reviews.slice(0, 4).map(review => <li key={review.assignment_id} className="min-w-0"><DashboardWorkItem
                    href={`/user/reviews/${review.assignment_id}`} title={teamNameFromReview(review)}
                    detail={`${review.panel_name || 'Human panel'} / ${formatDate(review.assigned_at)}`} status={reviewActionLabel(review.status)} /></li>)}
                </ul>
              )}
            </ReadFeedback>
          </SubmissionsSection>
        </div>
      </div>

      <div className="@container">
        <div className="grid min-w-0 gap-5 @5xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <SubmissionsSection title="Teams" description={hasTeamAccess || !teamsReady ? 'Teams you manage or participate in.' : 'Team operations appear here once you create or join a team.'}
            actions={<DirectoryAction href="/user/teams">Manage teams</DirectoryAction>}>
            <div className="grid min-w-0 gap-3">
              <ReadFeedback source="managedTeams" read={reads.managedTeams} onRetry={onRetrySource} />
              <ReadFeedback source="memberships" read={reads.memberships} onRetry={onRetrySource} />
              {teamsReady && !hasTeamAccess ? <SubmissionsEmptyState title="No team context yet" description="You can still evaluate materials independently. Team activity and setup appear after you create or join a team." /> : null}
              {data.managedTeams.length > 0 ? <ul aria-label="Managed teams" className="grid min-w-0 list-none gap-3">
                {data.managedTeams.slice(0, 3).map(team => <li key={team.cohort_id} className="min-w-0"><DashboardWorkItem
                  href={`/user/teams/${team.cohort_id}`} title={team.name} detail={`${team.member_count ?? 0} members / ${modeLabel(team)}`} status="Manage" /></li>)}
              </ul> : null}
              {data.managedTeams.length === 0 && data.memberships.length > 0 ? <ul aria-label="Team memberships" className="grid min-w-0 list-none gap-3">
                {data.memberships.slice(0, 3).map(team => <li key={team.team_id} className="min-w-0"><DashboardWorkItem
                  href="/user/new-submission" title={team.name} detail={modeLabel(team)} status="Member" /></li>)}
              </ul> : null}
            </div>
          </SubmissionsSection>
          <div className="hidden min-w-0 md:block">
            <SubmissionsSection title="Team operations" description="Human-review requests and recent team activity."
              actions={reads.pendingRequests.state === 'ready' && data.pendingRequests.length > 0 ? <Button asChild variant="outline"><Link href="/user/human-review"><UserCheck aria-hidden="true" className="size-4" />Review requests</Link></Button> : null}>
              <div className="grid min-w-0 gap-4">
                <UserPageHeaderStats columnsClassName="grid-cols-1 @lg:grid-cols-3" items={[
                  { label: 'Managed teams', value: countValue(reads.managedTeams, data.managedTeams.length) },
                  { label: 'Team members', value: countValue(reads.managedTeams, stats.managedPeople) },
                  { label: 'Requests', value: countValue(reads.pendingRequests, data.pendingRequests.length) },
                ]} />
                <ReadFeedback source="pendingRequests" read={reads.pendingRequests} onRetry={onRetrySource} />
                <ReadFeedback source="analytics" read={reads.analytics} onRetry={onRetrySource}>
                  {recentTeamActivity.length > 0 ? <ul aria-label="Recent team activity" className="grid min-w-0 list-none gap-3">
                    {recentTeamActivity.map(item => <li key={item.deck_id} className="min-w-0"><DashboardWorkItem
                      href={`/user/team-submissions/${item.deck_id}`} title={item.team_name} detail={`${item.version} / ${formatDate(item.created_at)}`} status={item.status} /></li>)}
                  </ul> : <ContentState kind="empty" title="No recent completed activity" description="Recent team activity will appear once managed team submissions start moving through review." />}
                </ReadFeedback>
              </div>
            </SubmissionsSection>
          </div>
        </div>
      </div>
      {scout}
    </PageFrame>
  )
}
