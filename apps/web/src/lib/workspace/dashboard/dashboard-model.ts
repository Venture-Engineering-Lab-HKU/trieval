import { formatBranchStatus } from '../branches'
import type { DashboardData, DashboardReads, ReviewAssignment, TeamContext, TeamRow } from './dashboard-contracts'

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

export function teamNameFromReview(review: ReviewAssignment) {
  const deck = asOne(review.decks)
  const team = asOne(deck?.teams)
  return team?.team_name || 'Assigned submission'
}

export function reviewActionLabel(status: ReviewAssignment['status']) {
  if (status === 'completed') return 'View review'
  if (status === 'evaluating') return 'Continue'
  return 'Start review'
}

export function formatDate(value?: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function modeLabel(team: TeamRow | TeamContext) {
  if (team.evaluation_mode_policy === 'locked' && team.locked_evaluation_mode) {
    return `Locked to ${team.locked_evaluation_mode.toUpperCase()}`
  }
  return 'Flexible evaluation'
}

export function dashboardDataFromReads(reads: DashboardReads): DashboardData {
  return {
    submissions: reads.submissions.state === 'ready' ? reads.submissions.value : [],
    reviews: reads.reviews.state === 'ready' ? reads.reviews.value : [],
    managedTeams: reads.managedTeams.state === 'ready' ? reads.managedTeams.value : [],
    memberships: reads.memberships.state === 'ready' ? reads.memberships.value : [],
    pendingRequests: reads.pendingRequests.state === 'ready' ? reads.pendingRequests.value : [],
    analytics: reads.analytics.state === 'ready' ? reads.analytics.value : null,
  }
}

export function summarizeDashboard(data: DashboardData) {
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
}

export function dashboardAssistantVisibleState(data: DashboardData, stats: ReturnType<typeof summarizeDashboard>) {
  return {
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
  }
}
