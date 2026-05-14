import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/cohort-utils'
import { formatVersionName } from '@/lib/versions/version-format'
import type { EvaluationMetric } from '@/lib/types'

type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  criterion_scores?: Record<string, number> | null
  metrics_config?: EvaluationMetric[] | null
  assignments: {
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: { judge_id: string; name: string } | null
  } | Array<{
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: { judge_id: string; name: string } | null
  }>
}

type ReviewerEvaluationRow = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: { name?: string } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  created_at: string
  judges?: { judge_id: string; name: string } | Array<{ judge_id: string; name: string }> | null
}

type AgentReportRow = {
  report_id: string
  deck_id: string
  average_score: number
  decision: 'recommended' | 'not_recommended' | 'partial'
  criteria_averages?: Record<string, number> | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  reviewer_count: number
  created_at: string
  evaluation_jobs?: {
    rubric_snapshot?: { metrics?: EvaluationMetric[] } | null
  } | Array<{
    rubric_snapshot?: { metrics?: EvaluationMetric[] } | null
  }> | null
  reviewer_evaluations?: ReviewerEvaluationRow[] | null
}

function asOne<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function joinList(value?: string[] | null): string | null {
  if (!Array.isArray(value) || value.length === 0) return null
  return value.filter(Boolean).join(' ')
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { id: deckId } = await params

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('deck_id, team_id, cohort_id')
      .eq('deck_id', deckId)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    if (auth.role !== 'super_admin' && deck.cohort_id) {
      const owned = await assertCohortOwnership(deck.cohort_id, auth.user.id, db)
      if (!owned) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const { data: team, error: teamError } = await db
      .from('teams')
      .select('team_id, team_name, track, created_at')
      .eq('team_id', deck.team_id)
      .single()

    if (teamError || !team) {
      return NextResponse.json({ error: 'Team not found' }, { status: 404 })
    }

    const { data: branches, error: branchesError } = await db
      .from('decks')
      .select(`
        deck_id,
        status,
        file_url,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        branch_name,
        branch_notes,
        branch_order,
        branch_created_from_deck_id,
        cohort_id,
        cohorts (
          cohort_id,
          name,
          evaluation_mode_policy,
          locked_evaluation_mode
        ),
        content_type,
        source_type
      `)
      .eq('team_id', deck.team_id)
      .order('branch_order', { ascending: true })
      .order('created_at', { ascending: true })

    if (branchesError) {
      return NextResponse.json({ error: 'Failed to load versions' }, { status: 500 })
    }

    const deckIds = (branches || []).map((b) => b.deck_id)
    let evaluationsByDeckId = new Map<string, EvaluationRow[]>()
    let agentReportsByDeckId = new Map<string, AgentReportRow[]>()

    if (deckIds.length > 0) {
      const { data: evaluations, error: evaluationsError } = await db
        .from('evaluations')
        .select(`
          evaluation_id,
          overall_score,
          pass_fail,
          recommend_vote,
          feedback_pros,
          feedback_cons,
          feedback_recommendations,
          created_at,
          criterion_scores,
          metrics_config,
          assignments!inner (
            assignment_id,
            deck_id,
            panel_name,
            status,
            assignment_type,
            judges (
              judge_id,
              name
            )
          )
        `)
        .in('assignments.deck_id', deckIds)
        .order('created_at', { ascending: false })

      if (evaluationsError) {
        return NextResponse.json({ error: 'Failed to load reports' }, { status: 500 })
      }

      evaluationsByDeckId = new Map()
      ;((evaluations || []) as unknown as EvaluationRow[]).forEach((evaluation) => {
        const assignment = asOne(evaluation.assignments)
        if (!assignment?.deck_id) return
        const current = evaluationsByDeckId.get(assignment.deck_id) || []
        current.push(evaluation)
        evaluationsByDeckId.set(assignment.deck_id, current)
      })

      const { data: agentReports, error: agentReportsError } = await db
        .from('evaluation_reports')
        .select(`
          report_id,
          deck_id,
          average_score,
          decision,
          criteria_averages,
          strengths,
          concerns,
          recommendations,
          reviewer_count,
          created_at,
          evaluation_jobs (
            rubric_snapshot
          ),
          reviewer_evaluations (
            reviewer_evaluation_id,
            judge_id,
            custom_judge_id,
            judge_snapshot,
            overall_score,
            pass_fail,
            recommend_vote,
            criterion_scores,
            comments,
            pros,
            cons,
            recommendations,
            created_at,
            judges (
              judge_id,
              name
            )
          )
        `)
        .in('deck_id', deckIds)
        .order('created_at', { ascending: false })

      if (agentReportsError) {
        return NextResponse.json({ error: 'Failed to load agent reports' }, { status: 500 })
      }

      agentReportsByDeckId = new Map()
      ;((agentReports || []) as AgentReportRow[]).forEach((report) => {
        const current = agentReportsByDeckId.get(report.deck_id) || []
        current.push(report)
        agentReportsByDeckId.set(report.deck_id, current)
      })
    }

    return NextResponse.json({
      submission: {
        submission_id: team.team_id,
        title: team.team_name,
        track: team.track,
        created_at: team.created_at,
      },
      branches: (branches || []).map((branch) => {
        const latestAgentReport = agentReportsByDeckId.get(branch.deck_id)?.[0] || null
        const agentJob = asOne(latestAgentReport?.evaluation_jobs)
        const agentMetrics = agentJob?.rubric_snapshot?.metrics ?? null
        const agentReviewerReports = latestAgentReport?.reviewer_evaluations?.map((reviewer) => {
          const judge = asOne(reviewer.judges)
          const judgeName = judge?.name || reviewer.judge_snapshot?.name || 'Reviewer'

          return {
            evaluation_id: reviewer.reviewer_evaluation_id,
            overall_score: reviewer.overall_score,
            pass_fail: reviewer.pass_fail,
            recommend_vote: reviewer.recommend_vote,
            feedback_pros: joinList(reviewer.pros),
            feedback_cons: joinList(reviewer.cons),
            feedback_recommendations: joinList(reviewer.recommendations),
            created_at: reviewer.created_at,
            criterion_scores: reviewer.criterion_scores,
            metrics_config: agentMetrics,
            assignment_type: 'ai' as const,
            panel_name: latestAgentReport.reviewer_count
              ? `${latestAgentReport.reviewer_count} reviewers`
              : 'Reviewer panel',
            judge_id: judge?.judge_id || reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : null),
            judge_name: judgeName,
          }
        }) || []

        const legacyEvaluations = (evaluationsByDeckId.get(branch.deck_id) || []).map((evaluation) => {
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
            assignment_id: assignment?.assignment_id || null,
            assignment_type: assignment?.assignment_type || null,
            panel_name: assignment?.panel_name || null,
            judge_id: judge?.judge_id || null,
            judge_name: judge?.name || null,
          }
        })

        const evaluations = agentReviewerReports.length > 0 ? agentReviewerReports : legacyEvaluations
        const latestReport = latestAgentReport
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
              assignment_type: 'ai' as const,
              panel_name: `${latestAgentReport.reviewer_count} reviewers`,
              judge_id: null,
              judge_name: 'Panel average',
            }
          : evaluations[0] || null

        return {
          branch_id: branch.deck_id,
          branch_name: formatVersionName(branch.branch_name, branch.branch_order),
          branch_notes: branch.branch_notes,
          branch_order: branch.branch_order || 1,
          branch_created_from_deck_id: branch.branch_created_from_deck_id,
          status: branch.status,
          file_url: branch.file_url,
          cohort_id: branch.cohort_id,
          requested_evaluation_mode: branch.requested_evaluation_mode,
          request_notes: branch.request_notes,
          created_at: branch.created_at,
          content_type: branch.content_type,
          source_type: branch.source_type,
          latest_report: latestReport,
          reports: evaluations,
        }
      }),
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load submission' }, { status: 500 })
  }
}
