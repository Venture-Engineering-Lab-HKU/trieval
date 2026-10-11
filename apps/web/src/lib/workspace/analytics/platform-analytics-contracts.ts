export type AnalyticsTimeRange = '7d' | '30d' | '90d' | 'all'
export type PlatformAnalyticsScope = { timeRange: AnalyticsTimeRange; cohortFilter: string | null }
export const TIME_RANGE_DAYS: Record<AnalyticsTimeRange, number | null> = { '7d': 7, '30d': 30, '90d': 90, all: null }

export type PlatformReportRow = {
  score_max?: number | null
  evaluation_jobs?: unknown
  report_id: string
  deck_id: string
  average_score: number
  pass_rate: number
  decision: string
  created_at: string
  teams?: { team_name?: string | null } | Array<{ team_name?: string | null } | null> | null
}
export type PlatformReviewerRow = {
  score_max?: number | null
  evaluation_jobs?: unknown
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  overall_score: number
  // Retain the original finite Number(value) criterion conversion/skip policy.
  criterion_scores?: unknown
  judge_snapshot?: { name?: string | null } | null
}
export type PlatformJobRow = { job_id: string; mode: string; status: string }
export type PlatformAnalyticsInput = {
  totalDecks: number
  totalJobs: number
  totalReports: number
  reports: PlatformReportRow[]
  reviewerEvals: PlatformReviewerRow[]
  jobs: PlatformJobRow[]
}
export type PlatformTeamOption = { cohort_id: string; name: string }
export type PlatformRead<T> =
  | { state: 'ready'; data: T; error: null }
  | { state: 'loading' | 'unavailable'; data: null; error: string | null }

export interface PlatformAnalyticsData {
  scoreScaleMax: number | null
  reviewerScoreScaleMax: number | null
  scoreScaleNote: string
  totalDecks: number
  totalJobs: number
  totalReports: number
  averageScore: number | null
  passRate: number | null
  recommendedRate: number | null

  scoreTrend: Array<{ date: string; avgScore: number; reports: number }>
  criteriaPerformance: Array<{ criterion: string; average: number }>
  judgeUtilization: Array<{ name: string; evaluations: number; avgScore: number | null; isCustom: boolean }>
  decisionBreakdown: Array<{ label: string; count: number; color: string }>
  jobModes: Array<{ mode: string; count: number }>
  jobStatuses: Array<{ status: string; count: number }>
  recentReports: Array<{
    report_id: string
    deck_id: string
    team_name: string
    average_score: number
    pass_rate: number
    decision: string
    created_at: string
  }>
}
