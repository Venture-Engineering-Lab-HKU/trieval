'use client'

import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowUpRight,
  AlertTriangle,
  ClipboardCheck,
  FileText,
  ListChecks,
  MessageCircle,
  Plus,
  RefreshCw,
  Settings2,
  UserCheck,
  UsersRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { isAdminTier } from '@/lib/auth'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { PageLoader } from '@/components/layout/page-loader'
import {
  PageLoadingSkeleton,
  SkeletonCardGrid,
  SkeletonPanel,
} from '@/components/layout/page-loading-skeleton'
import {
  EntrepreneurSubmissionCard,
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'
import { DashboardScoutPanel } from '@/components/assistant/surfaces/dashboard/dashboard-scout-panel'

type SubmissionRow = {
  submission_id: string
  title: string
  track?: string | null
  latest_status: string
  latest_score: number | null
  updated_at: string
  branches: Array<{
    branch_id: string
    branch_name: string
    status: string
    latest_score: number | null
  }>
}

type ReviewAssignment = {
  assignment_id: string
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  assigned_at?: string | null
  decks?: {
    deck_id?: string
    version?: string | null
    status?: string | null
    requested_evaluation_mode?: string | null
    teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
  } | Array<{
    deck_id?: string
    version?: string | null
    status?: string | null
    requested_evaluation_mode?: string | null
    teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
  }> | null
}

type TeamRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

type AssignmentRequest = {
  request_id: string
  status: string
  panel_name?: string | null
  requested_at?: string | null
}

type AnalyticsData = {
  totalDecks?: number
  totalJobs?: number
  totalAssignments?: number
  entrepreneurCount?: number
  evaluatorCount?: number
  averageScore?: number | null
  recommendedRate?: number | null
  recentActivity?: Array<{
    deck_id: string
    team_name: string
    version: string
    status: string
    created_at: string
  }>
}

type DashboardData = {
  submissions: SubmissionRow[]
  reviews: ReviewAssignment[]
  managedTeams: TeamRow[]
  memberships: TeamContext[]
  pendingRequests: AssignmentRequest[]
  analytics: AnalyticsData | null
}

const emptyDashboard: DashboardData = {
  submissions: [],
  reviews: [],
  managedTeams: [],
  memberships: [],
  pendingRequests: [],
  analytics: null,
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

type FetchResult<T> = {
  value: T
  ok: boolean
}

async function fetchJson<T>(url: string, fallback: T): Promise<FetchResult<T>> {
  try {
    const response = await authFetch(url)
    if (!response.ok) return { value: fallback, ok: false }
    try {
      return { value: await response.json() as T, ok: true }
    } catch {
      return { value: fallback, ok: false }
    }
  } catch {
    return { value: fallback, ok: false }
  }
}

function teamNameFromReview(review: ReviewAssignment) {
  const deck = asOne(review.decks)
  const team = asOne(deck?.teams)
  return team?.team_name || 'Assigned submission'
}

function reviewActionLabel(status: ReviewAssignment['status']) {
  if (status === 'completed') return 'View review'
  if (status === 'evaluating') return 'Continue'
  return 'Start review'
}

function formatDate(value?: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function modeLabel(team: TeamRow | TeamContext) {
  if (team.evaluation_mode_policy === 'locked' && team.locked_evaluation_mode) {
    return `Locked to ${team.locked_evaluation_mode.toUpperCase()}`
  }
  return 'Flexible evaluation'
}

function DashboardCard({
  title,
  description,
  href,
  icon,
}: {
  title: string
  description: string
  href: string
  icon: ReactNode
}) {
  return (
    <Link
      href={href}
      className="group rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 transition hover:border-[#9fe870] hover:shadow-[rgba(14,15,12,0.08)_0_16px_36px]"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid size-11 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
          {icon}
        </div>
        <ArrowUpRight className="size-5 text-[#454745] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#163300]" />
      </div>
      <h3 className="mt-4 text-lg font-black">{title}</h3>
      <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{description}</p>
    </Link>
  )
}

function WorkItem({
  title,
  detail,
  href,
  status,
}: {
  title: string
  detail: string
  href: string
  status: string
}) {
  return (
    <Link
      href={href}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 transition hover:border-[#9fe870] hover:bg-white"
    >
      <div className="min-w-0">
        <div className="truncate text-base font-black">{title}</div>
        <div className="mt-1 text-sm font-semibold text-[#454745]">{detail}</div>
      </div>
      <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-black uppercase tracking-wide text-[#454745]">
        {status}
      </span>
    </Link>
  )
}

function MobileQuickLink({
  title,
  href,
  icon,
}: {
  title: string
  href: string
  icon: ReactNode
}) {
  return (
    <Link
      href={href}
      className="flex min-w-[150px] shrink-0 items-center gap-3 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-3.5"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">{icon}</span>
      <span className="text-sm font-black">{title}</span>
    </Link>
  )
}

export default function UserWorkspacePage() {
  const router = useRouter()
  const { loading: authLoading, user, profile } = useAuth()
  const userId = user?.id ?? null
  const isAdminUser = Boolean(
    profile && (isAdminTier(profile.role) || profile.roles.some(isAdminTier))
  )
  const [data, setData] = useState<DashboardData>(emptyDashboard)
  const [loading, setLoading] = useState(true)
  const [loadWarning, setLoadWarning] = useState<string | null>(null)
  const [reloadVersion, setReloadVersion] = useState(0)
  const [scoutOpen, setScoutOpen] = useState(false)

  useEffect(() => {
    if (authLoading) return
    if (!userId) {
      router.replace('/auth/login')
      return
    }

    let mounted = true

    const load = async () => {
      setLoading(true)
      setLoadWarning(null)
      try {
        const submissionsPromise = fetchJson<{ data?: SubmissionRow[] }>('/api/user/submissions', { data: [] })
        const reviewsPromise = fetchJson<{ data?: ReviewAssignment[] }>('/api/user/review-assignments?limit=6', { data: [] })
        const teamsPromise = fetchJson<{ cohorts?: TeamRow[] }>('/api/cohorts?status=active', { cohorts: [] })
        const membershipsPromise = fetchJson<{ teams?: TeamContext[] }>('/api/user/team-contexts', { teams: [] })
        const requestsPromise = fetchJson<{ data?: AssignmentRequest[] }>('/api/human-assignment-requests?status=pending', { data: [] })
        const analyticsPromise: Promise<FetchResult<AnalyticsData | null>> = isAdminUser
          ? fetchJson<AnalyticsData | null>('/api/admin/analytics?compact=1', null)
          : Promise.resolve({ value: null, ok: true })

        const [
          submissionsPayload,
          reviewsPayload,
          membershipsPayload,
        ] = await Promise.all([
          submissionsPromise,
          reviewsPromise,
          membershipsPromise,
        ])

        if (!mounted) return
        setData((current) => ({
          ...current,
          submissions: submissionsPayload.value.data || [],
          reviews: reviewsPayload.value.data || [],
          memberships: membershipsPayload.value.teams || [],
        }))
        let hadFailure = !submissionsPayload.ok || !reviewsPayload.ok || !membershipsPayload.ok
        setLoadWarning(hadFailure ? 'Some workspace sections could not be loaded. Available information is shown below.' : null)
        setLoading(false)

        const [teamsPayload, requestsPayload, analyticsPayload] = await Promise.all([
          teamsPromise,
          requestsPromise,
          analyticsPromise,
        ])

        if (!mounted) return
        setData((current) => ({
          ...current,
          managedTeams: teamsPayload.value.cohorts || [],
          pendingRequests: requestsPayload.value.data || [],
          analytics: analyticsPayload.value,
        }))
        hadFailure = hadFailure || !teamsPayload.ok || !requestsPayload.ok || !analyticsPayload.ok
        setLoadWarning(hadFailure ? 'Some workspace sections could not be loaded. Available information is shown below.' : null)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void load()

    return () => {
      mounted = false
    }
  }, [authLoading, isAdminUser, reloadVersion, router, userId])

  const stats = useMemo(() => {
    const versions = data.submissions.reduce((sum, item) => sum + item.branches.length, 0)
    const reports = data.submissions.filter((item) => item.latest_score !== null).length
    const openReviews = data.reviews.filter((item) => item.status !== 'completed').length
    const managedPeople = data.managedTeams.reduce((sum, team) => sum + (team.member_count ?? 0), 0)

    return {
      versions,
      reports,
      openReviews,
      managedPeople,
    }
  }, [data])

  const hasTeamAccess = data.managedTeams.length > 0 || data.memberships.length > 0
  const recentTeamActivity = data.analytics?.recentActivity?.slice(0, 4) || []
  const assistantVisibleState = useMemo(() => ({
    counts: {
      submissions: data.submissions.length,
      versions: stats.versions,
      reportsReady: stats.reports,
      openReviews: stats.openReviews,
      managedTeams: data.managedTeams.length,
      teamMemberships: data.memberships.length,
      pendingReviewRequests: data.pendingRequests.length,
    },
    recentSubmissions: data.submissions.slice(0, 4).map((submission) => ({
      title: submission.title,
      status: formatBranchStatus(submission.latest_status),
      score: submission.latest_score,
      href: `/user/submissions/${submission.submission_id}`,
    })),
    assignedReviews: data.reviews.slice(0, 4).map((review) => ({
      title: teamNameFromReview(review),
      status: review.status,
      href: `/user/reviews/${review.assignment_id}`,
    })),
    teams: [
      ...data.managedTeams.slice(0, 3).map((team) => ({
        name: team.name,
        role: 'manager',
        mode: modeLabel(team),
        href: `/user/teams/${team.cohort_id}`,
      })),
      ...data.memberships.slice(0, 3).map((team) => ({
        name: team.name,
        role: 'member',
        mode: modeLabel(team),
        href: '/user/new-submission',
      })),
    ],
  }), [data, stats])

  if (authLoading) return <PageLoader label="Opening workspace" />
  if (!user) return null
  if (loading) {
    return (
      <PageLoadingSkeleton
        label="Loading workspace"
        maxWidthClassName="max-w-[1720px]"
        statCount={4}
        actionCount={2}
      >
        <SkeletonCardGrid />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </PageLoadingSkeleton>
    )
  }

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1720px]">
      <SubmissionsHero
        eyebrow="Workspace"
        title="Your evaluation workspace"
        description="Start a new submission, continue assigned reviews, or open a team from one clear starting point."
        actions={
          <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Button asChild className="hidden md:inline-flex">
              <Link href="/user/new-submission">
                <Plus className="size-4" />
                New submission
              </Link>
            </Button>
            <Button type="button" variant="outline" onClick={() => setScoutOpen(true)}>
              <MessageCircle className="size-4" />
              Ask Scout
            </Button>
          </div>
        }
      >
        <SubmissionsStatsGrid
          columnsClassName="grid-cols-2 xl:grid-cols-4"
          items={[
            { label: 'Submissions', value: data.submissions.length },
            { label: 'Versions', value: stats.versions },
            { label: 'Reports ready', value: stats.reports, tone: stats.reports > 0 ? 'success' : 'default' },
            { label: 'Open reviews', value: stats.openReviews, tone: stats.openReviews > 0 ? 'success' : 'default' },
          ]}
        />
      </SubmissionsHero>

      {loadWarning ? (
        <div className="flex flex-col gap-4 rounded-[22px] border border-[#e4c86a] bg-[#fff8d9] p-4 text-[#4d3d00] sm:flex-row sm:items-center sm:justify-between" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm font-bold leading-6">{loadWarning}</p>
          </div>
          <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => setReloadVersion((version) => version + 1)}>
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      ) : null}

      <section className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-1 md:hidden">
        <MobileQuickLink title="Submissions" href="/user/submissions" icon={<FileText className="size-5" />} />
        <MobileQuickLink title="Reviews" href="/user/reviews" icon={<ClipboardCheck className="size-5" />} />
        <MobileQuickLink title="Templates" href="/user/evaluation-profiles" icon={<ListChecks className="size-5" />} />
        <MobileQuickLink title="Settings" href="/user/settings" icon={<Settings2 className="size-5" />} />
      </section>

      <section className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        <DashboardCard
          title="Submissions"
          description="Track submitted materials, versions, reports, and evaluation progress."
          href="/user/submissions"
          icon={<FileText className="size-5" />}
        />
        <DashboardCard
          title="Reviews"
          description="Open assigned human reviews, save drafts, and submit rubric-backed evaluations."
          href="/user/reviews"
          icon={<ClipboardCheck className="size-5" />}
        />
        <DashboardCard
          title="Teams"
          description="Open team submissions, people, activity, and evaluation setup."
          href="/user/teams"
          icon={<UsersRound className="size-5" />}
        />
        <DashboardCard
          title="Evaluation templates"
          description="Choose how materials are scored, reviewed, and explained."
          href="/user/evaluation-profiles"
          icon={<ListChecks className="size-5" />}
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <SubmissionsSection
          title="Recent submissions"
          actions={
            <Link href="/user/submissions">
              <Button variant="outline">View all</Button>
            </Link>
          }
        >
          {data.submissions.length === 0 ? (
            <SubmissionsEmptyState
              title="No submissions yet"
              description="Add independent or team materials to start an evaluation."
              action={
                <Link href="/user/new-submission" className="inline-flex">
                  <Button>New submission</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4">
              {data.submissions.slice(0, 4).map((submission) => (
                <EntrepreneurSubmissionCard
                  key={submission.submission_id}
                  href={`/user/submissions/${submission.submission_id}`}
                  title={submission.title}
                  track={submission.track}
                  versionCount={submission.branches.length}
                  latestVersionLabel={submission.branches[submission.branches.length - 1]?.branch_name}
                  statusLabel={formatBranchStatus(submission.latest_status)}
                  scoreLabel={submission.latest_score === null ? 'Not scored' : submission.latest_score.toFixed(2)}
                  updatedAt={new Date(submission.updated_at).toLocaleDateString()}
                />
              ))}
            </div>
          )}
        </SubmissionsSection>

        <SubmissionsSection
          title="Assigned reviews"
          description="Manual reviews assigned directly to you."
          actions={
            <Link href="/user/reviews">
              <Button variant="outline">Open queue</Button>
            </Link>
          }
        >
          {data.reviews.length === 0 ? (
            <SubmissionsEmptyState
              title="No review assignments"
              description="Assigned reviews will appear here when materials are routed to you."
            />
          ) : (
            <div className="grid gap-3">
              {data.reviews.slice(0, 4).map((review) => (
                <WorkItem
                  key={review.assignment_id}
                  href={`/user/reviews/${review.assignment_id}`}
                  title={teamNameFromReview(review)}
                  detail={`${review.panel_name || 'Human panel'} / ${formatDate(review.assigned_at)}`}
                  status={reviewActionLabel(review.status)}
                />
              ))}
            </div>
          )}
        </SubmissionsSection>
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]">
        <SubmissionsSection
          title="Teams"
          description={
            hasTeamAccess
              ? 'Teams you manage or participate in.'
              : 'Team operations appear here once you create or join a team.'
          }
          actions={
            <Link href="/user/teams">
              <Button variant="outline">Manage teams</Button>
            </Link>
          }
        >
          {!hasTeamAccess ? (
            <SubmissionsEmptyState
              title="No team context yet"
              description="You can still evaluate materials independently. Team activity and setup appear after you create or join a team."
            />
          ) : (
            <div className="grid gap-3">
              {data.managedTeams.slice(0, 3).map((team) => (
                <WorkItem
                  key={team.cohort_id}
                  href={`/user/teams/${team.cohort_id}`}
                  title={team.name}
                  detail={`${team.member_count ?? 0} members / ${modeLabel(team)}`}
                  status="Manage"
                />
              ))}
              {data.managedTeams.length === 0
                ? data.memberships.slice(0, 3).map((team) => (
                    <WorkItem
                      key={team.team_id}
                      href="/user/new-submission"
                      title={team.name}
                      detail={modeLabel(team)}
                      status="Member"
                    />
                  ))
                : null}
            </div>
          )}
        </SubmissionsSection>

        <div className="hidden md:block">
          <SubmissionsSection
            title="Team operations"
            description="Human-review requests and recent team activity."
            actions={
              data.pendingRequests.length > 0 ? (
                <Link href="/user/human-review">
                  <Button variant="outline">
                    <UserCheck className="size-4" />
                    Review requests
                  </Button>
                </Link>
              ) : null
            }
          >
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="text-[11px] font-black uppercase tracking-wide text-[#454745]">Managed teams</div>
                <div className="mt-2 text-3xl font-black">{data.managedTeams.length}</div>
              </div>
              <div className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="text-[11px] font-black uppercase tracking-wide text-[#454745]">Team members</div>
                <div className="mt-2 text-3xl font-black">{stats.managedPeople}</div>
              </div>
              <div className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="text-[11px] font-black uppercase tracking-wide text-[#454745]">Requests</div>
                <div className="mt-2 text-3xl font-black">{data.pendingRequests.length}</div>
              </div>
              </div>

              {recentTeamActivity.length > 0 ? (
                <div className="grid gap-3">
                  {recentTeamActivity.map((item) => (
                    <WorkItem
                      key={item.deck_id}
                      href={`/user/team-submissions/${item.deck_id}`}
                      title={item.team_name}
                      detail={`${item.version} / ${formatDate(item.created_at)}`}
                      status={item.status}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-[18px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-5 text-sm font-semibold text-[#454745]">
                  Recent team activity will appear once managed team submissions start moving through review.
                </div>
              )}
            </div>
          </SubmissionsSection>
        </div>
      </section>

      <DashboardScoutPanel
        open={scoutOpen}
        visibleState={assistantVisibleState}
        onClose={() => setScoutOpen(false)}
      />
    </SubmissionsPageShell>
  )
}
