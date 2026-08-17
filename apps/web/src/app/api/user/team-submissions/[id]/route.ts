import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, adminRoles } from '@/lib/server-auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'
import { formatVersionName } from '@/lib/versions/version-format'
import { formatJudgeDisplayName } from '@/lib/evaluation/judge-utils'
import type { EvaluationMetric } from '@/lib/types'

type JudgeProfile = {
  judge_id: string
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  years_in_vc?: number | null
}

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
    judges?: JudgeProfile | null
  } | Array<{
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: JudgeProfile | null
  }>
}

type ReviewerEvaluationRow = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: Partial<JudgeProfile> | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  rejection_reasons?: string[] | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  raw_response?: unknown
  reviewer_rubric_evaluations?: ReviewerRubricEvaluationRow[] | null
  created_at: string
  judges?: JudgeProfile | JudgeProfile[] | null
}

type ReviewerRubricEvaluationRow = {
  reviewer_rubric_evaluation_id: string
  rubric_id: string
  rubric_name: string
  run_mode?: 'fast' | 'detailed' | 'full' | null
  overall_score?: number | null
  recommendation?: string | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  judge_specific_take?: string | null
  visual_grounding?: string | null
  criterion_scores?: Record<string, number | null> | null
  criterion_reasoning?: Record<string, string> | null
  slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
  repaired_json?: boolean | null
  error?: string | null
  raw_response?: unknown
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
    job_id?: string
    rubric_snapshot?: { metrics?: EvaluationMetric[] } | null
    evaluation_depth?: 'fast' | 'detailed' | null
    model_snapshot?: Record<string, unknown> | null
  } | Array<{
    job_id?: string
    rubric_snapshot?: { metrics?: EvaluationMetric[] } | null
    evaluation_depth?: 'fast' | 'detailed' | null
    model_snapshot?: Record<string, unknown> | null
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function firstStringArray(...values: unknown[]): string[] {
  for (const value of values) {
    const items = asStringArray(value)
    if (items.length > 0) return items
  }
  return []
}

function nonEmptyRecord<T extends Record<string, unknown>>(value?: T | null): T | null {
  return value && Object.keys(value).length > 0 ? value : null
}

function asNumberRecord(value: unknown): Record<string, number | null> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'number' || item === null)) as Record<string, number | null>
}

function asStringRecord(value: unknown): Record<string, string> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'string')) as Record<string, string>
}

function asSlideReferences(value: unknown): Array<{ slide_number?: number | string; reason?: string }> | null {
  if (!Array.isArray(value)) return null
  const output: Array<{ slide_number?: number | string; reason?: string }> = []
  for (const item of value) {
    const record = asRecord(item)
    if (!record) continue
    const slideNumber = record.slide_number
    const reason = record.reason
    output.push({
      slide_number: typeof slideNumber === 'string' || typeof slideNumber === 'number' ? slideNumber : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    })
  }
  return output
}

function firstSlideReferences(...values: unknown[]): Array<{ slide_number?: number | string; reason?: string }> | null {
  for (const value of values) {
    const items = asSlideReferences(value)
    if (items?.length) return items
  }
  return null
}

function directVisualEvidenceFromRawResponse(rawResponse: unknown) {
  const response = asRecord(rawResponse)
  const rows = response?.rows
  if (!Array.isArray(rows)) return null

  return rows.map((row) => {
    const record = asRecord(row) || {}
    return {
      rubric_id: typeof record.rubric_id === 'string' ? record.rubric_id : 'rubric',
      rubric_name: typeof record.rubric_name === 'string' ? record.rubric_name : 'Rubric',
      score: typeof record.overall_score === 'number' ? record.overall_score : null,
      run_mode: typeof record.run_mode === 'string' ? record.run_mode : null,
      recommendation: typeof record.recommendation === 'string' ? record.recommendation : null,
      strengths: asStringArray(record.strengths),
      concerns: asStringArray(record.concerns),
      recommendations: asStringArray(record.recommendations),
      visual_grounding: typeof record.overall_visual_grounding === 'string' ? record.overall_visual_grounding : null,
      judge_specific_take: typeof record.judge_specific_take === 'string' ? record.judge_specific_take : null,
      criterion_scores: asNumberRecord(record.scores),
      criterion_reasoning: asStringRecord(record.criterion_reasoning),
      slide_references: asSlideReferences(record.slide_references),
      repaired_json: Boolean(record.repaired_json),
      error: typeof record.error === 'string' ? record.error : null,
    }
  })
}

function visualEvidenceFromRubricRows(rows?: ReviewerRubricEvaluationRow[] | null) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  return [...rows]
    .sort((left, right) => left.rubric_name.localeCompare(right.rubric_name))
    .map((row) => {
      const raw = asRecord(row.raw_response) || {}
      return {
        rubric_id: row.rubric_id,
        rubric_name: row.rubric_name,
        score: row.overall_score ?? (typeof raw.overall_score === 'number' ? raw.overall_score : null),
        run_mode: row.run_mode ?? (typeof raw.run_mode === 'string' ? raw.run_mode : null),
        recommendation: row.recommendation ?? (typeof raw.recommendation === 'string' ? raw.recommendation : null),
        strengths: firstStringArray(row.strengths, raw.strengths),
        concerns: firstStringArray(row.concerns, raw.concerns),
        recommendations: firstStringArray(row.recommendations, raw.recommendations),
        visual_grounding: row.visual_grounding ?? (typeof raw.overall_visual_grounding === 'string' ? raw.overall_visual_grounding : null),
        judge_specific_take: row.judge_specific_take ?? (typeof raw.judge_specific_take === 'string' ? raw.judge_specific_take : null),
        criterion_scores: nonEmptyRecord(row.criterion_scores) || asNumberRecord(raw.scores),
        criterion_reasoning: nonEmptyRecord(row.criterion_reasoning) || asStringRecord(raw.criterion_reasoning),
        slide_references: firstSlideReferences(row.slide_references, raw.slide_references),
        repaired_json: Boolean(row.repaired_json || raw.repaired_json),
        error: row.error ?? (typeof raw.error === 'string' ? raw.error : null),
        raw_response: row.raw_response ?? null,
      }
    })
}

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
    const { data: evaluationJobs } = deckIds.length > 0
      ? await db
        .from('evaluation_jobs')
        .select('deck_id, status, created_at')
        .in('deck_id', deckIds)
        .order('created_at', { ascending: false })
      : { data: [] }
    const latestJobByDeckId = new Map<string, string>()
    for (const job of evaluationJobs || []) {
      if (!latestJobByDeckId.has(job.deck_id)) latestJobByDeckId.set(job.deck_id, job.status)
    }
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
            job_id,
            rubric_snapshot,
            evaluation_depth,
            model_snapshot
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
        const latestJobStatus = latestJobByDeckId.get(branch.deck_id)
        const displayStatus = latestJobStatus === 'queued' || latestJobStatus === 'running'
          ? 'evaluating'
          : latestJobStatus === 'completed' || latestJobStatus === 'partial'
            ? 'completed'
            : latestJobStatus === 'failed'
              ? 'failed'
              : branch.status
        const agentJob = asOne(latestAgentReport?.evaluation_jobs)
        const agentMetrics = agentJob?.rubric_snapshot?.metrics ?? null
        const agentDepth = agentJob?.evaluation_depth ?? null
        const agentModel = typeof agentJob?.model_snapshot?.reviewer === 'string' ? agentJob.model_snapshot.reviewer : null
        const agentRepresentation = typeof agentJob?.model_snapshot?.document_representation === 'string' ? agentJob.model_snapshot.document_representation : null
        const agentReviewerReports = latestAgentReport?.reviewer_evaluations?.map((reviewer) => {
          const judge = asOne(reviewer.judges)
          const judgeName = judge
            ? formatJudgeDisplayName(judge)
            : reviewer.judge_snapshot?.name
              ? formatJudgeDisplayName(reviewer.judge_snapshot)
              : 'Reviewer'
          const visualEvidence = visualEvidenceFromRubricRows(reviewer.reviewer_rubric_evaluations) ||
            directVisualEvidenceFromRawResponse(reviewer.raw_response)

          return {
            evaluation_id: reviewer.reviewer_evaluation_id,
            evaluation_job_id: agentJob?.job_id || null,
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
            document_representation: agentRepresentation,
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
        const latestReport = latestAgentReport
          ? {
              evaluation_id: latestAgentReport.report_id,
              evaluation_job_id: agentJob?.job_id || null,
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
              document_representation: agentRepresentation,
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
          status: displayStatus,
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
