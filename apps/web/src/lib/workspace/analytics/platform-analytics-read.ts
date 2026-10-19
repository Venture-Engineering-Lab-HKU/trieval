import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { projectPlatformAnalytics } from './platform-analytics-model'
import { readAnalyticsPages } from './read-pages'
import { storedScoreMax } from '@/lib/evaluation/reports/score-scale'
import { isJudgeOwnedEvaluationJob } from '@/lib/evaluation/reports/report-contract'
import { TIME_RANGE_DAYS, type PlatformAnalyticsScope, type PlatformJobRow, type PlatformReportRow, type PlatformReviewerRow, type PlatformTeamOption } from './platform-analytics-contracts'

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string'
const optionalText = (value: unknown) => value == null || text(value)
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value)

function validReport(value: unknown) {
  if (!record(value) || !['report_id', 'deck_id', 'decision', 'created_at'].every(key => text(value[key])) || !number(value.average_score) || !number(value.pass_rate)) return false
  const team = Array.isArray(value.teams) ? value.teams[0] ?? null : value.teams
  return team == null || (record(team) && optionalText(team.team_name))
}
function validReviewer(value: unknown) {
  return record(value) && text(value.reviewer_evaluation_id) && number(value.overall_score) &&
    optionalText(value.judge_id) && optionalText(value.custom_judge_id) &&
    (value.judge_snapshot == null || (record(value.judge_snapshot) && optionalText(value.judge_snapshot.name)))
}
function validJob(value: unknown) {
  return record(value) && ['job_id', 'mode', 'status'].every(key => text(value[key]))
}
function countResult(value: { error: unknown; count: number | null }) {
  if (value.error || value.count === null || !Number.isSafeInteger(value.count) || value.count < 0) throw new Error('Analytics counts unavailable')
  return value.count
}
export async function readPlatformAnalytics({ timeRange, cohortFilter }: PlatformAnalyticsScope) {
  const days = TIME_RANGE_DAYS[timeRange]
  const cutoff = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null

  // Counts are all-time;
  // All detail sources use the range and optional deck-derived cohort scope.
  let decksCountQ = supabase.from('decks').select('*', { count: 'exact', head: true })
  let jobsCountQ = supabase.from('evaluation_jobs').select('*', { count: 'exact', head: true })
  let reportsCountQ = supabase.from('evaluation_reports').select(`*, evaluation_jobs!inner(status)${cohortFilter ? ', decks!inner(cohort_id)' : ''}`, { count: 'exact', head: true }).eq('evaluation_jobs.status', 'completed')
  if (cohortFilter) {
    decksCountQ = decksCountQ.eq('cohort_id', cohortFilter)
    jobsCountQ = jobsCountQ.eq('cohort_id', cohortFilter)
    reportsCountQ = reportsCountQ.eq('decks.cohort_id', cohortFilter)
  }
  const counts = await Promise.all([decksCountQ, jobsCountQ, reportsCountQ])
  const [totalDecks, totalJobs, totalReports] = counts.map(countResult)

  let reportsQuery = supabase.from('evaluation_reports')
    .select(`report_id, deck_id, team_id, average_score, pass_rate, decision, created_at, teams(team_name), evaluation_jobs!inner(status, model_snapshot)${cohortFilter ? ', decks!inner(cohort_id)' : ''}`, { count: 'exact' })
    .eq('evaluation_jobs.status', 'completed')
    .order('created_at', { ascending: false })
    .order('report_id', { ascending: false })
  if (cutoff) reportsQuery = reportsQuery.gte('created_at', cutoff)
  if (cohortFilter) reportsQuery = reportsQuery.eq('decks.cohort_id', cohortFilter)
  const allReports = await readAnalyticsPages<PlatformReportRow>((from, to) => reportsQuery.range(from, to), validReport, 'report_id')
  const reports = allReports
    .filter(row => !isJudgeOwnedEvaluationJob(row.evaluation_jobs))
    .map(row => ({ ...row, score_max: storedScoreMax(row.evaluation_jobs) }))

  let reviewerQuery = supabase.from('reviewer_evaluations')
    .select(`reviewer_evaluation_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at, evaluation_jobs!inner(status, model_snapshot${cohortFilter ? ', decks!inner(cohort_id)' : ''})`, { count: 'exact' })
    .eq('evaluation_jobs.status', 'completed')
    .order('created_at', { ascending: false }).order('reviewer_evaluation_id', { ascending: false })
  if (cutoff) reviewerQuery = reviewerQuery.gte('created_at', cutoff)
  if (cohortFilter) reviewerQuery = reviewerQuery.eq('evaluation_jobs.decks.cohort_id', cohortFilter)
  const reviewerEvals = (await readAnalyticsPages<PlatformReviewerRow>((from, to) => reviewerQuery.range(from, to), validReviewer, 'reviewer_evaluation_id'))
    .filter(row => !isJudgeOwnedEvaluationJob(row.evaluation_jobs))
    .map(row => ({ ...row, score_max: storedScoreMax(row.evaluation_jobs) }))

  let jobsQuery = supabase.from('evaluation_jobs').select('job_id, mode, status, created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).order('job_id', { ascending: false })
  if (cutoff) jobsQuery = jobsQuery.gte('created_at', cutoff)
  if (cohortFilter) jobsQuery = jobsQuery.eq('cohort_id', cohortFilter)
  const jobs = await readAnalyticsPages<PlatformJobRow>((from, to) => jobsQuery.range(from, to), validJob, 'job_id')

  return projectPlatformAnalytics({ totalDecks, totalJobs, totalReports, reports, reviewerEvals, jobs })
}

// Same active-team endpoint as the existing CohortSelector. no-store preserves
// its uncached initial read and allows explicit recovery. No new scope parameter.
export async function readPlatformTeamOptions(): Promise<PlatformTeamOption[]> {
  const response = await authFetch('/api/cohorts?status=active', { cache: 'no-store' })
  if (!response.ok) throw new Error('Team options unavailable')
  const payload: unknown = await response.json()
  if (!record(payload) || !Array.isArray(payload.cohorts) || !payload.cohorts.every(row => record(row) && text(row.cohort_id) && text(row.name))) throw new Error('Invalid team options')
  return payload.cohorts
}
