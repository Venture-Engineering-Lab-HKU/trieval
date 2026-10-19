import { normalizeEvaluationReportMode } from '@/lib/evaluation/evaluation-report-mode'
import { formatVersionName } from '@/lib/versions/version-format'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type { EvaluationResultsReport, EvaluationReport } from './contracts'
import type {
  EvaluationWithJudge,
  AgentReviewerEvaluation,
  AgentReport,
  DeckVersionRow,
  VersionLegacyEvaluationRow,
} from './admin-contracts'
import { asOne } from './relations'
import { reportVisualEvidence } from './evidence'
import { joinFeedback } from './feedback'
import { isJudgeOwnedEvaluationJob } from './report-contract'
export { joinFeedback } from './feedback'

// Admin contracts intentionally retain legacy zero omission, feedback punctuation,
// identity/experience fallbacks, timestamp synthesis and version-summary policy.
export function mapAgentReviewerToEvaluation(
  reviewer: AgentReviewerEvaluation,
  evaluationDepth?: 'fast' | 'detailed' | null,
  evaluationProfileId?: string | null
): EvaluationWithJudge {
  const systemJudge = asOne(reviewer.judges)
  const snapshot = reviewer.judge_snapshot || {}
  const judgeId = systemJudge?.judge_id || reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : snapshot.judge_id || '')
  const judgeName = systemJudge?.name || snapshot.name || 'Agent reviewer'

  return {
    evaluation_id: reviewer.reviewer_evaluation_id,
    criterion_scores: reviewer.criterion_scores || {},
    created_at: reviewer.created_at,
    raw_response: reviewer.raw_response,
    visual_evidence: reportVisualEvidence(reviewer.reviewer_rubric_evaluations, reviewer.raw_response, 'admin'),
    overall_score: Number(reviewer.overall_score || 0),
    feedback_pros: joinFeedback(reviewer.pros),
    feedback_cons: joinFeedback(reviewer.cons),
    feedback_recommendations: joinFeedback(reviewer.recommendations),
    comments: reviewer.comments,
    rejection_reasons: reviewer.rejection_reasons || [],
    recommend_vote: reviewer.recommend_vote || (reviewer.pass_fail ? 'Y' : 'N'),
    evaluation_depth: evaluationDepth || normalizeEvaluationReportMode(
      reviewer.reviewer_rubric_evaluations?.find((row) => row.run_mode)?.run_mode
    ) || 'fast',
    evaluation_profile_id: evaluationProfileId || null,
    pass_fail: reviewer.pass_fail,
    assignments: {
      judges: {
        judge_id: judgeId,
        name: judgeName,
        personality: systemJudge?.personality || snapshot.personality,
        expertise: systemJudge?.expertise || snapshot.expertise,
        years_in_vc: systemJudge?.years_in_vc || snapshot.years_in_vc,
        title: systemJudge?.title || snapshot.title,
        firm: systemJudge?.firm || snapshot.firm,
      },
    },
  }
}

export function toEvaluationResultsReport(evaluation: EvaluationWithJudge): EvaluationResultsReport {
  return {
    evaluation_id: evaluation.evaluation_id,
    overall_score: evaluation.overall_score,
    pass_fail: evaluation.pass_fail,
    recommend_vote: evaluation.recommend_vote,
    feedback_pros: evaluation.feedback_pros,
    feedback_cons: evaluation.feedback_cons,
    feedback_recommendations: evaluation.feedback_recommendations,
    comments: evaluation.comments ?? null,
    rejection_reasons: evaluation.rejection_reasons || [],
    created_at: evaluation.created_at || new Date().toISOString(),
    criterion_scores: getDisplayScores(evaluation),
    assignment_type: 'ai',
    panel_name: 'Agent reviewer panel',
    evaluation_depth: evaluation.evaluation_depth || 'fast',
    judge_name: evaluation.assignments?.judges?.name || 'Reviewer',
    judge_id: evaluation.assignments?.judges?.judge_id || null,
    judge_title: evaluation.assignments?.judges?.title || null,
    judge_firm: evaluation.assignments?.judges?.firm || null,
    judge_expertise: evaluation.assignments?.judges?.expertise || null,
    judge_personality: evaluation.assignments?.judges?.personality || null,
    judge_years_in_vc: evaluation.assignments?.judges?.years_in_vc ?? null,
    raw_response: evaluation.raw_response ?? null,
    visual_evidence: evaluation.visual_evidence || null,
  }
}

export function getDisplayScores(evaluation: EvaluationWithJudge): Record<string, number> {
  if (evaluation.criterion_scores && Object.keys(evaluation.criterion_scores).length > 0) {
    return evaluation.criterion_scores
  }
  const legacy: Record<string, number> = {}
  if (evaluation.score_novelty) legacy['novelty'] = evaluation.score_novelty
  if (evaluation.score_usefulness) legacy['usefulness'] = evaluation.score_usefulness
  if (evaluation.score_team) legacy['team'] = evaluation.score_team
  if (evaluation.score_market) legacy['market'] = evaluation.score_market
  if (evaluation.score_traction) legacy['traction'] = evaluation.score_traction
  if (evaluation.score_financials) legacy['financials'] = evaluation.score_financials
  if (evaluation.score_story_design) legacy['presentation'] = evaluation.score_story_design
  return legacy
}

export function makeVersionReportFromAgent(report: AgentReport): EvaluationReport | null {
  if (!report.report_id || typeof report.average_score !== 'number' || isJudgeOwnedEvaluationJob(report.evaluation_jobs)) return null
  const job = asOne(report.evaluation_jobs)
  return {
    evaluation_id: report.report_id,
    overall_score: report.average_score,
    pass_fail: report.decision === 'recommended',
    recommend_vote: report.decision === 'recommended' ? 'Y' : 'N',
    feedback_pros: null,
    feedback_cons: null,
    feedback_recommendations: null,
    comments: null,
    rejection_reasons: [],
    created_at: report.created_at,
    criterion_scores: null,
    evaluation_depth: normalizeEvaluationReportMode(job?.evaluation_depth) || 'fast',
    assignment_type: 'ai',
    panel_name: 'Reviewer panel',
    judge_name: 'Panel average',
  }
}

export function makeVersionReportFromLegacy(row: VersionLegacyEvaluationRow): EvaluationReport {
  return {
    evaluation_id: row.evaluation_id,
    overall_score: row.overall_score,
    pass_fail: row.pass_fail,
    recommend_vote: row.recommend_vote || (row.pass_fail ? 'Y' : 'N'),
    feedback_pros: null,
    feedback_cons: null,
    feedback_recommendations: null,
    comments: null,
    rejection_reasons: [],
    created_at: row.created_at,
    criterion_scores: null,
    evaluation_depth: 'fast',
    assignment_type: 'ai',
    panel_name: 'Legacy evaluation',
    judge_name: 'Reviewer',
  }
}

export function toBranchPayload(row: DeckVersionRow, latestReport: EvaluationReport | null): BranchPayload {
  return {
    branch_id: row.deck_id,
    branch_name: formatVersionName(row.branch_name, row.branch_order),
    branch_notes: row.branch_notes,
    branch_order: row.branch_order || 1,
    branch_created_from_deck_id: row.branch_created_from_deck_id,
    status: row.status,
    file_url: row.file_url,
    cohort_id: row.cohort_id,
    content_type: row.content_type,
    source_type: row.source_type,
    requested_evaluation_mode: row.requested_evaluation_mode || 'ai',
    request_notes: row.request_notes,
    created_at: row.created_at,
    latest_report: latestReport,
    reports: latestReport ? [latestReport] : [],
  }
}
