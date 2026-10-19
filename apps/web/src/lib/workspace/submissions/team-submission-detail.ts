import type { EvaluationDepth, ReviewerSelectionMode } from '../../evaluation-agent/types'
import { isJudgeOwnedReportPayload } from '../../evaluation/reports/report-contract'
import type { BranchPayload, EvaluationReport } from './contracts'

export type { EvaluationDepth }
export type ReviewerSelection = ReviewerSelectionMode
export type ReviewerReadState = 'loading' | 'ready' | 'unavailable'

// Presentation context only. Server API/resource checks remain authoritative.
export type TeamSubmissionContext =
  | { kind: 'standalone' }
  | { kind: 'team'; cohortId: string; canManage: boolean }

export type ReviewerOption = {
  reviewer_id: string
  name: string
  role_label?: string | null
  source?: 'custom' | 'system'
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
}

export type EvaluationJobEvent = {
  event_id: string
  step: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  message: string
  created_at: string
}

export type EvaluationJobPayload = {
  job_id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'partial'
  current_step: string
  error_message?: string | null
}

export type SubmissionPayload = {
  submission_id: string
  title: string
  track?: string | null
  created_at: string
  team_context?: { name?: string | null } | null
}

export function teamSubmissionBackHref(context: TeamSubmissionContext): string {
  return context.kind === 'team'
    ? `/user/teams/${context.cohortId}/submissions`
    : '/user/team-submissions'
}

export function teamSubmissionReviewerUrl(
  context: TeamSubmissionContext,
  selectedBranch: BranchPayload | null,
): string | null {
  if (context.kind === 'team') {
    return context.canManage
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(context.cohortId)}`
      : null
  }
  return selectedBranch?.cohort_id
    ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedBranch.cohort_id)}`
    : '/api/user/reviewers'
}

// Preserve the routes' distinct historical refresh-selection rules.
export function refreshedTeamBranchId(
  context: Pick<TeamSubmissionContext, 'kind'>,
  current: string | null,
  branches: BranchPayload[],
): string | null {
  if (context.kind === 'standalone' && current) return current
  if (current && branches.some((branch) => branch.branch_id === current)) return current
  return branches[branches.length - 1]?.branch_id || null
}

export function selectedTeamBranch(branches: BranchPayload[], id: string | null): BranchPayload | null {
  return branches.find((branch) => branch.branch_id === id) || branches[0] || null
}

export function selectedTeamReport(branch: BranchPayload | null, id: string | null): EvaluationReport | null {
  return branch?.reports.find((report) => report.evaluation_id === id) || branch?.reports[0] || null
}

export function teamSubmissionSummary(branches: BranchPayload[]) {
  const scored = branches.filter((branch) =>
    branch.latest_report && !isJudgeOwnedReportPayload(branch.latest_report))
  const best = scored.reduce<BranchPayload | null>((current, branch) => {
    if (!current) return branch
    return (branch.latest_report?.overall_score || 0) > (current.latest_report?.overall_score || 0)
      ? branch
      : current
  }, null)
  return { fileCount: branches.length, totalReportCount: branches.flatMap((branch) => branch.reports).length, best }
}

export function teamVersionSummary(branch: BranchPayload | null) {
  const reports = branch?.reports || []
  const scoredReports = reports.filter((report) => !isJudgeOwnedReportPayload(report))
  const scoreTotal = scoredReports.reduce((sum, report) => sum + report.overall_score, 0)
  const passCount = scoredReports.filter((report) => report.pass_fail).length
  return {
    reportCount: reports.length,
    averageScore: scoredReports.length ? scoreTotal / scoredReports.length : null,
    passPercent: scoredReports.length ? `${Math.round((passCount / scoredReports.length) * 100)}%` : '-',
  }
}

export function isTerminalTeamEvaluation(job: EvaluationJobPayload | null): boolean {
  return job?.status === 'completed' || job?.status === 'failed' || job?.status === 'partial'
}
