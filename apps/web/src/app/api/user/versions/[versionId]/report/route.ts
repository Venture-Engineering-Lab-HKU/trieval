import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { requireAuth } from '@/lib/server-auth'
import {
  isJudgeOwnedEvaluationJob,
  withoutAggregateReportFields,
  withoutJudgeOwnedReviewerAggregates,
} from '@/lib/evaluation/reports/report-contract'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { versionId } = await params
    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('deck_id, cohort_id, submitted_by_user_id')
      .eq('deck_id', versionId)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Version not found' }, { status: 404 })
    }

    const allowed = await canAccessDeck({
      authRole: auth.profile.roles.includes('super_admin') ? 'super_admin' : auth.profile.role,
      authUserId: auth.user.id,
      submittedByUserId: deck.submitted_by_user_id,
      cohortId: deck.cohort_id,
      db,
    })

    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: report, error: reportError } = await db
      .from('evaluation_reports')
      .select(`
        report_id,
        job_id,
        deck_id,
        team_id,
        average_score,
        pass_count,
        reviewer_count,
        pass_rate,
        decision,
        criteria_averages,
        strengths,
        concerns,
        recommendations,
        created_at,
        evaluation_jobs!inner(status, model_snapshot)
      `)
      .eq('deck_id', versionId)
      .in('evaluation_jobs.status', ['completed', 'partial'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (reportError) {
      return NextResponse.json({ error: reportError.message }, { status: 500 })
    }

    if (!report) {
      return NextResponse.json({ data: null })
    }

    const [{ data: reviewers, error: reviewerError }, { data: evidence, error: evidenceError }] = await Promise.all([
      db
        .from('reviewer_evaluations')
        .select(`
          reviewer_evaluation_id,
          report_id,
          job_id,
          judge_id,
          custom_judge_id,
          judge_snapshot,
          overall_score,
          pass_fail,
          recommend_vote,
          criterion_scores,
          criterion_reasoning,
          comments,
          pros,
          cons,
          recommendations,
          rejection_reasons,
          raw_response,
          reviewer_rubric_evaluations (
            reviewer_rubric_evaluation_id,
            rubric_id,
            rubric_name,
            run_mode,
            overall_score,
            recommendation,
            strengths,
            concerns,
            recommendations,
            judge_specific_take,
            visual_grounding,
            criterion_scores,
            criterion_reasoning,
            slide_references,
            repaired_json,
            error,
            raw_response
          ),
          created_at,
          judges (
            judge_id,
            name,
            role_label
          )
        `)
        .eq('report_id', report.report_id)
        .order('created_at', { ascending: true }),
      db
        .from('evaluation_evidence')
        .select(`
          evidence_id,
          job_id,
          deck_id,
          deck_summary,
          structured_evidence,
          research_evidence,
          research_sources,
          prompt_injection_findings,
          raw_model_output,
          created_at
        `)
        .eq('job_id', report.job_id)
        .maybeSingle(),
    ])

    if (reviewerError || evidenceError || !Array.isArray(reviewers) || reviewers.length !== report.reviewer_count) {
      return NextResponse.json({ error: 'Version report details unavailable' }, { status: 503 })
    }

    const judgeOwned = isJudgeOwnedEvaluationJob(report.evaluation_jobs)
    const publicReport = judgeOwned
      ? { ...withoutAggregateReportFields(report), aggregation: 'none' as const }
      : report

    return NextResponse.json({
      data: {
        ...publicReport,
        reviewer_evaluations: judgeOwned
          ? reviewers.map((reviewer) => withoutJudgeOwnedReviewerAggregates(reviewer))
          : reviewers,
        evaluation_evidence: evidence || null,
      },
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load version report' }, { status: 500 })
  }
}
