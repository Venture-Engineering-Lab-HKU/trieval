import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'
import { formatVersionName } from '@/lib/versions/version-format'
import type { EvaluationRow, AgentReportRow } from '@/lib/evaluation/reports/submission-contracts'
import { submissionReportSet } from '@/lib/evaluation/reports/submission-read'
import { submissionPanelSummary } from '@/lib/evaluation/reports/panel-summary'
import { asOne } from '@/lib/evaluation/reports/relations'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'evaluator', ...adminRoles()])
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient() ?? auth.supabase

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
      const access = await getCohortUserAccess(deck.cohort_id, auth.user.id, auth.supabase)
      if (!access.canRead) {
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
              name,
              role_label,
              title,
              firm,
              expertise,
              personality,
              years_in_vc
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
            rubric_snapshot,
            evaluation_depth,
            model_snapshot,
            evaluation_evidence (
              panel_summary:raw_model_output->question_panel->report->deck
            )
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
            rejection_reasons,
            pros,
            cons,
            recommendations,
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
              role_label,
              title,
              firm,
              expertise,
              personality,
              years_in_vc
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
        team_context: (() => {
          const firstBranch = (branches || [])[0]
          const cohort = firstBranch
            ? (Array.isArray(firstBranch.cohorts) ? firstBranch.cohorts[0] : firstBranch.cohorts)
            : null
          return cohort ? {
            team_id: cohort.cohort_id,
            name: cohort.name,
            evaluation_mode_policy: cohort.evaluation_mode_policy,
            locked_evaluation_mode: cohort.locked_evaluation_mode,
          } : null
        })(),
      },
      branches: (branches || []).map((branch) => {
        const latestAgentReport = agentReportsByDeckId.get(branch.deck_id)?.[0] || null
        const { reports: evaluations, latest_report: latestReport } = submissionReportSet(
          latestAgentReport, evaluationsByDeckId.get(branch.deck_id) || [],
        )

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
          panel_summary: submissionPanelSummary(latestAgentReport),
        }
      }),
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load submission' }, { status: 500 })
  }
}
