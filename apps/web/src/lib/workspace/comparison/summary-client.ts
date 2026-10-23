import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDeckEvaluationSummaries, type AgentReportRow, type LegacyEvaluationRow } from '@/lib/evaluation/reports/summary-read'
import { readExportPages } from '@/lib/exports/read-pages'
import type { ComparisonGroupRow, ComparisonGroupJudgeRow, ComparisonGroupSummary, DeckRow, EvaluationRow, VideoAnalysisRow } from './summary-contracts'
import { comparisonSummaryJudges, comparisonGroupSummary } from './summary-read'
import { groupCategoryRankings, hasRankableContract, latestRankingReports, type RankingReportRow, type RankingCategoryRow } from './ranking-read'

// Required source failures and incomplete pages are unavailable, never empty
// success. Group-derived FK filters avoid capped discovery/large ID-list URLs.
export async function fetchComparisonGroupSummary(db: SupabaseClient, groupId: string, options: { includeCategoryRankings?: boolean } = {}): Promise<ComparisonGroupSummary | null> {
  const { data: group, error } = await db.from('comparison_groups').select('*').eq('group_id', groupId).maybeSingle()
  if (error) throw new Error('Comparison group unavailable')
  if (!group) return null

  const judgeQuery = db.from('comparison_group_judges')
    .select('comparison_group_judge_id, judge_id, panel_name, position, judges(judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits)', { count: 'exact' })
    .eq('group_id', groupId).order('position', { ascending: true }).order('comparison_group_judge_id', { ascending: true })
  const groupJudges = await readExportPages<ComparisonGroupJudgeRow>((from, to) => judgeQuery.range(from, to), 'comparison_group_judge_id')
  const judges = comparisonSummaryJudges(groupJudges)
  const deckQuery = db.from('decks')
    .select('deck_id, team_id, version, content_type, source_type, status, file_url, created_at, teams(team_name)', { count: 'exact' })
    .eq('comparison_group_id', groupId).order('created_at', { ascending: true }).order('deck_id', { ascending: true })
  const decks = await readExportPages<DeckRow>((from, to) => deckQuery.range(from, to), 'deck_id')
  if (!decks.length) return comparisonGroupSummary(group as ComparisonGroupRow, judges, [], new Map(), [], [])

  const reportQuery = db.from('evaluation_reports')
    .select(options.includeCategoryRankings
      ? 'report_id, job_id, deck_id, average_score, pass_count, reviewer_count, created_at, evaluation_jobs!inner(rubric_snapshot, model_snapshot, status, prompt_snapshot, evaluation_profile_snapshot, evaluation_depth, user_notes), decks!inner(comparison_group_id)'
      : 'report_id, deck_id, average_score, pass_count, reviewer_count, created_at, evaluation_jobs!inner(rubric_snapshot, model_snapshot, status), decks!inner(comparison_group_id)', { count: 'exact' })
    .eq('decks.comparison_group_id', groupId).in('evaluation_jobs.status', ['completed','partial'])
    .order('created_at', { ascending: false }).order('report_id', { ascending: false })
  const evaluationQuery = db.from('evaluations')
    .select('evaluation_id, overall_score, pass_fail, recommend_vote, created_at, metrics_config, assignments!inner(assignment_id, deck_id, panel_name, decks!inner(comparison_group_id))', { count: 'exact' })
    .eq('assignments.decks.comparison_group_id', groupId).order('created_at', { ascending: false }).order('evaluation_id', { ascending: false })
  const videoQuery = db.from('video_analyses')
    .select('video_analysis_id, deck_id, status, summary, decks!inner(comparison_group_id)', { count: 'exact' })
    .eq('decks.comparison_group_id', groupId).order('video_analysis_id', { ascending: true })
  const [reports, evaluations, videoAnalyses] = await Promise.all([
    readExportPages<AgentReportRow & RankingReportRow>((from, to) => reportQuery.range(from, to), 'report_id'),
    readExportPages<EvaluationRow & LegacyEvaluationRow>((from, to) => evaluationQuery.range(from, to), 'evaluation_id'),
    readExportPages<VideoAnalysisRow>((from, to) => videoQuery.range(from, to), 'video_analysis_id'),
  ])
  const summary = comparisonGroupSummary(group as ComparisonGroupRow, judges, decks, adminDeckEvaluationSummaries(reports, evaluations), evaluations, videoAnalyses)
  if (!options.includeCategoryRankings) return summary
  let categories: RankingCategoryRow[] = []
  if (latestRankingReports(reports).some(hasRankableContract)) {
    // Page the category source itself; nested to-many embeds can silently cap it.
    const categoryQuery = db.from('reviewer_rubric_evaluations')
      .select('reviewer_rubric_evaluation_id, report_id, job_id, judge_id, custom_judge_id, judge_snapshot, rubric_id, rubric_name, overall_score, error, evaluation_reports!inner(decks!inner(comparison_group_id))', { count: 'exact' })
      .eq('evaluation_reports.decks.comparison_group_id', groupId)
      .order('reviewer_rubric_evaluation_id', { ascending: true })
    categories = await readExportPages<RankingCategoryRow>((from, to) => categoryQuery.range(from, to), 'reviewer_rubric_evaluation_id')
  }
  return { ...summary, category_rankings: groupCategoryRankings(decks, reports, categories) }
}
