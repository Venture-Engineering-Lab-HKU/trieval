import { formatJudgeDisplayName } from '@/lib/evaluation/judge-utils'
import type { EvaluationReport } from './contracts'
import type { AgentReportRow, EvaluationRow } from './submission-contracts'
import { asOne } from './relations'
import { reportVisualEvidence } from './evidence'
import { isJudgeOwnedEvaluationJob } from './report-contract'

function joinList(value?: string[] | null): string | null {
  if (!Array.isArray(value) || value.length === 0) return null
  return value.filter(Boolean).join(' ')
}

// Latest agent panel when it has reviewers; otherwise legacy/human assignments.
// The panel average remains the latest report even when reviewers fall back.
export function submissionReportSet(
  latestAgentReport: AgentReportRow | null,
  legacyRows: EvaluationRow[],
): { reports: EvaluationReport[]; latest_report: EvaluationReport | null } {
  const agentJob = asOne(latestAgentReport?.evaluation_jobs)
  const judgeOwned = isJudgeOwnedEvaluationJob(latestAgentReport?.evaluation_jobs)
  const agentMetrics = agentJob?.rubric_snapshot?.metrics ?? null
  const agentDepth = agentJob?.evaluation_depth ?? null
  const agentModel = typeof agentJob?.model_snapshot?.reviewer === 'string' ? agentJob.model_snapshot.reviewer : null
  const agentReviewerReports = latestAgentReport?.reviewer_evaluations?.map((reviewer) => {
    const judge = asOne(reviewer.judges)
    const judgeName = judge
      ? formatJudgeDisplayName(judge)
      : reviewer.judge_snapshot?.name
        ? formatJudgeDisplayName(reviewer.judge_snapshot)
        : 'Reviewer'
    const visualEvidence = reportVisualEvidence(reviewer.reviewer_rubric_evaluations, reviewer.raw_response, 'submission')

    return {
      evaluation_id: reviewer.reviewer_evaluation_id,
      overall_score: reviewer.overall_score,
      pass_fail: reviewer.pass_fail,
      recommend_vote: reviewer.recommend_vote,
      feedback_pros: joinList(reviewer.pros),
      feedback_cons: joinList(reviewer.cons),
      feedback_recommendations: joinList(reviewer.recommendations),
      comments: reviewer.comments,
      rejection_reasons: reviewer.rejection_reasons || [],
      created_at: reviewer.created_at,
      criterion_scores: reviewer.criterion_scores,
      metrics_config: agentMetrics,
      evaluation_depth: agentDepth,
      reviewer_model: agentModel,
      visual_evidence: visualEvidence,
      raw_response: reviewer.raw_response,
      assignment_type: 'ai' as const,
      panel_name: latestAgentReport.reviewer_count
        ? `${latestAgentReport.reviewer_count} reviewers`
        : 'Reviewer panel',
      judge_id: judge?.judge_id || reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : null),
      judge_name: judgeName,
      judge_title: judge?.title || reviewer.judge_snapshot?.title || null,
      judge_firm: judge?.firm || reviewer.judge_snapshot?.firm || null,
      judge_expertise: judge?.expertise || reviewer.judge_snapshot?.expertise || null,
      judge_personality: judge?.personality || reviewer.judge_snapshot?.personality || null,
      judge_years_in_vc: judge?.years_in_vc ?? reviewer.judge_snapshot?.years_in_vc ?? null,
    }
  }) || []

  const legacyEvaluations = legacyRows.map((evaluation) => {
    const assignment = asOne(evaluation.assignments)
    const judge = asOne(assignment?.judges)

    return {
      evaluation_id: evaluation.evaluation_id,
      overall_score: evaluation.overall_score,
      pass_fail: evaluation.pass_fail,
      recommend_vote: evaluation.recommend_vote,
      feedback_pros: evaluation.feedback_pros,
      feedback_cons: evaluation.feedback_cons,
      feedback_recommendations: evaluation.feedback_recommendations,
      created_at: evaluation.created_at,
      criterion_scores: evaluation.criterion_scores,
      metrics_config: evaluation.metrics_config,
      evaluation_depth: 'fast' as const,
      assignment_id: assignment?.assignment_id || null,
      assignment_type: assignment?.assignment_type || null,
      panel_name: assignment?.panel_name || null,
      judge_id: judge?.judge_id || null,
      judge_name: judge ? formatJudgeDisplayName(judge) : null,
      judge_title: judge?.title || null,
      judge_firm: judge?.firm || null,
      judge_expertise: judge?.expertise || null,
      judge_personality: judge?.personality || null,
      judge_years_in_vc: judge?.years_in_vc ?? null,
    }
  })
  const evaluations = agentReviewerReports.length > 0 ? agentReviewerReports : legacyEvaluations
  const latestReport = latestAgentReport && !judgeOwned
    ? {
        evaluation_id: latestAgentReport.report_id,
        overall_score: latestAgentReport.average_score,
        pass_fail: latestAgentReport.decision === 'recommended',
        recommend_vote: latestAgentReport.decision === 'recommended' ? 'Y' as const : 'N' as const,
        feedback_pros: joinList(latestAgentReport.strengths),
        feedback_cons: joinList(latestAgentReport.concerns),
        feedback_recommendations: joinList(latestAgentReport.recommendations),
        created_at: latestAgentReport.created_at,
        criterion_scores: latestAgentReport.criteria_averages,
        metrics_config: agentMetrics,
        evaluation_depth: agentDepth,
        reviewer_model: agentModel,
        assignment_type: 'ai' as const,
        panel_name: `${latestAgentReport.reviewer_count} reviewers`,
        judge_id: null,
        judge_name: 'Panel average',
      }
    : evaluations[0] || null

  return { reports: evaluations, latest_report: latestReport }
}
