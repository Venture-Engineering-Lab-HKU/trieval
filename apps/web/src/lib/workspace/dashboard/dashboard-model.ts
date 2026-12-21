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

export function dashboardSubmissionDetail(submission: DashboardData['submissions'][number]) {
  const latest = submission.branches.at(-1)
  const version = latest?.branch_name ? `Latest version: ${latest.branch_name}` : 'No version label'
  return `${version} · ${formatBranchStatus(submission.latest_status)}`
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

export function dashboardScore(value: number) {
  return value > 10 ? value / 10 : value
}

export function dashboardScoreSeries(data: DashboardData) {
  const months = new Map<string, { label: string; total: number; count: number }>()
  for (const row of data.submissions) {
    if (row.latest_score === null || !Number.isFinite(row.latest_score)) continue
    const date = new Date(row.updated_at)
    if (Number.isNaN(date.getTime())) continue
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const current = months.get(key) || { label: date.toLocaleDateString(undefined, { month: 'short' }), total: 0, count: 0 }
    current.total += dashboardScore(row.latest_score)
    current.count += 1
    months.set(key, current)
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([key, value]) => ({
    key,
    label: value.label,
    value: value.total / value.count,
  }))
}

export function dashboardStatusSeries(data: DashboardData) {
  const counts = new Map<string, number>()
  for (const row of data.submissions) {
    const label = formatBranchStatus(row.latest_status)
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  return [...counts.entries()].map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, 5)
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
      score: submission.latest_score === null ? null : dashboardScore(submission.latest_score),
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

// ---- Home (owner-approved redesign, 21 December 2026) ----

const DAY = 86_400_000

export function greetingFor(now: Date) {
  const hour = now.getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

export function firstName(fullName?: string | null) {
  return (fullName || '').trim().split(/\s+/)[0] || ''
}

export type TeamWindow = { state: 'open' | 'not-open' | 'closed'; label: string; daysLeft: number | null }

/** Whether a team takes decks now, in words: "Open · closes in 3 days". */
export function teamWindow(team: Pick<TeamRow, 'submission_opens_at' | 'submission_closes_at'>, now: Date): TeamWindow {
  const opens = team.submission_opens_at ? new Date(team.submission_opens_at).getTime() : null
  const closes = team.submission_closes_at ? new Date(team.submission_closes_at).getTime() : null
  const time = now.getTime()
  if (closes !== null && Number.isFinite(closes) && closes <= time) return { state: 'closed', label: 'Closed', daysLeft: null }
  if (opens !== null && Number.isFinite(opens) && opens > time) return { state: 'not-open', label: `Opens ${formatDate(team.submission_opens_at)}`, daysLeft: null }
  if (closes === null || !Number.isFinite(closes)) return { state: 'open', label: 'Open', daysLeft: null }
  const daysLeft = Math.ceil((closes - time) / DAY)
  return { state: 'open', label: daysLeft <= 1 ? 'Open · closes today' : `Open · closes in ${daysLeft} days`, daysLeft }
}

/** The team Home leads with: the one closing soonest, else an open one, else the newest. */
export function pickSpotlightTeam(teams: TeamRow[], now: Date): TeamRow | null {
  if (!teams.length) return null
  const windows = teams.map(team => ({ team, window: teamWindow(team, now) }))
  const closing = windows.filter(item => item.window.state === 'open' && item.window.daysLeft !== null)
    .sort((a, b) => (a.window.daysLeft ?? 0) - (b.window.daysLeft ?? 0))
  return (closing[0] || windows.find(item => item.window.state === 'open') || windows[0]).team
}

export function timeAgo(value: string | null | undefined, now: Date) {
  if (!value) return ''
  const then = new Date(value).getTime()
  if (!Number.isFinite(then)) return ''
  const minutes = Math.max(0, Math.round((now.getTime() - then) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(hours / 24)
  return days < 7 ? `${days} ${days === 1 ? 'day' : 'days'} ago` : formatDate(value)
}
