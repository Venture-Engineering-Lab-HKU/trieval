import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { formatVersionName } from '@/lib/versions/version-format'
import { csvCell, csvHeader } from '@/lib/exports/csv'
import { readExportPages } from '@/lib/exports/read-pages'
import { isJudgeOwnedModelSnapshot } from '@/lib/evaluation/reports/report-contract'

interface FlatRow {
  result_source: string
  report_id: string
  evaluation_id: string
  created_at: string
  deck_created_at: string
  team_id: string
  team_name: string
  track: string
  deck_id: string
  deck_version: string
  deck_legacy_version: string
  submission_version_name: string
  submission_version_order: number | ''
  submission_version_label: string
  deck_status: string
  assignment_id: string
  panel_name: string
  judge_id: string
  judge_name: string
  llm_model: string
  overall_score: number | ''
  pass_fail: string
  recommend_vote: string
  duration_sec: number | ''
  score_investor_readiness: number | ''
  score_evidence_traction: number | ''
  score_narrative_emotion: number | ''
  score_risk_execution: number | ''
  score_visual_deck_quality: number | ''
  metrics_count: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  gemini_rubric_scores?: string
  gemini_rubric_rows?: string
}

type AgentRubricRow = {
  rubric_id: string
  rubric_name: string
  run_mode?: string | null
  overall_score?: number | null
  recommendation?: string | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  judge_specific_take?: string | null
  visual_grounding?: string | null
  criterion_scores?: Record<string, unknown> | null
  criterion_reasoning?: Record<string, unknown> | null
  slide_references?: unknown[] | null
  error?: string | null
}

type AgentReviewerRow = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    name?: string
    title?: string
    firm?: string
    expertise?: string
  } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, unknown> | null
  comments?: string | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  reviewer_rubric_evaluations?: AgentRubricRow[] | null
  created_at: string
  judges?: {
    judge_id?: string
    name?: string
  } | {
    judge_id?: string
    name?: string
  }[] | null
}

type AgentReportRow = {
  reviewer_count: number
  report_id: string
  created_at: string
  deck_id: string
  average_score: number
  decision: 'recommended' | 'not_recommended' | 'partial'
  reviewer_evaluations?: AgentReviewerRow[] | null
  evaluation_jobs?: {
    model_snapshot?: {
      reviewer?: string
      aggregation?: string
      report_contract_version?: string
    } | null
    rubric_snapshot?: {
      metrics?: unknown[]
    } | null
  } | {
    model_snapshot?: {
      reviewer?: string
      aggregation?: string
      report_contract_version?: string
    } | null
    rubric_snapshot?: {
      metrics?: unknown[]
    } | null
  }[] | null
  decks?: {
    deck_id?: string
    version?: string
    branch_name?: string | null
    branch_order?: number | null
    created_at?: string
    status?: string
    team_id?: string
    teams?: {
      team_id?: string
      team_name?: string
      track?: string | null
    } | {
      team_id?: string
      team_name?: string
      track?: string | null
    }[] | null
  } | {
    deck_id?: string
    version?: string
    branch_name?: string | null
    branch_order?: number | null
    created_at?: string
    status?: string
    team_id?: string
    teams?: {
      team_id?: string
      team_name?: string
      track?: string | null
    } | {
      team_id?: string
      team_name?: string
      track?: string | null
    }[] | null
  }[] | null
}

function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] || null) : value
}

function scoreFrom(criteria: Record<string, unknown> | null | undefined, key: string): number | '' {
  if (!criteria || typeof criteria !== 'object') return ''
  const raw = criteria[key]
  const num = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(num) ? num : ''
}

function joinList(value: string[] | null | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join(' ') : ''
}

function versionLabel(branchName: string | null | undefined, branchOrder: number | null | undefined, legacyVersion: string | null | undefined): string {
  if (branchName || branchOrder) return formatVersionName(branchName, branchOrder)
  if (legacyVersion === 'before') return 'Initial pitch'
  if (legacyVersion === 'after') return 'Version 2'
  return legacyVersion || ''
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const cohortId = new URL(request.url).searchParams.get('cohort_id')
    if (auth.role !== 'super_admin' && !cohortId) {
      return NextResponse.json({ error: 'cohort_id is required' }, { status: 400 })
    }
    if (cohortId && auth.role !== 'super_admin') {
      const owned = await assertCohortOwnership(cohortId, auth.user.id, db)
      if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    let legacyQuery = db
      .from('evaluations')
      .select(`
        evaluation_id,
        created_at,
        llm_model,
        overall_score,
        pass_fail,
        recommend_vote,
        duration_sec,
        criterion_scores,
        metrics_config,
        feedback_pros,
        feedback_cons,
        feedback_recommendations,
        assignments!inner (
          assignment_id,
          panel_name,
          judge_id,
          judges (
            judge_id,
            name
          ),
          decks!inner (
            deck_id,
            version,
            branch_name,
            branch_order,
            created_at,
            status,
            team_id,
            teams (
              team_id,
              team_name,
              track
            )
          )
        )
      `, { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('evaluation_id', { ascending: false })

    if (cohortId) {
      legacyQuery = legacyQuery.eq('assignments.decks.cohort_id', cohortId)
    }

    const data = await readExportPages<NonNullable<Awaited<typeof legacyQuery>['data']>[number]>((from, to) => legacyQuery.range(from, to), 'evaluation_id')

    const legacyRows: FlatRow[] = data.map((row) => {
      const assignment = asSingle(row.assignments)
      const deck = asSingle(assignment?.decks)
      const team = asSingle(deck?.teams)
      const judge = asSingle(assignment?.judges)
      const criteria = (row.criterion_scores || {}) as Record<string, unknown>
      const label = versionLabel(deck?.branch_name, deck?.branch_order, deck?.version)

      return {
        result_source: 'legacy',
        report_id: '',
        evaluation_id: row.evaluation_id,
        created_at: row.created_at,
        deck_created_at: deck?.created_at || '',
        team_id: deck?.team_id || '',
        team_name: team?.team_name || 'Unknown Team',
        track: team?.track || 'General',
        deck_id: deck?.deck_id || '',
        deck_version: label,
        deck_legacy_version: deck?.version || '',
        submission_version_name: deck?.branch_name || '',
        submission_version_order: deck?.branch_order || '',
        submission_version_label: label,
        deck_status: deck?.status || '',
        assignment_id: assignment?.assignment_id || '',
        panel_name: assignment?.panel_name || '',
        judge_id: assignment?.judge_id || '',
        judge_name: judge?.name || '',
        llm_model: row.llm_model || '',
        overall_score: Number(row.overall_score || 0),
        pass_fail: row.pass_fail ? 'PASS' : 'FAIL',
        recommend_vote: row.recommend_vote || (row.pass_fail ? 'Y' : 'N'),
        duration_sec: row.duration_sec || '',
        score_investor_readiness: scoreFrom(criteria, 'investor_readiness'),
        score_evidence_traction: scoreFrom(criteria, 'evidence_traction'),
        score_narrative_emotion: scoreFrom(criteria, 'narrative_emotion'),
        score_risk_execution: scoreFrom(criteria, 'risk_execution'),
        score_visual_deck_quality: scoreFrom(criteria, 'visual_deck_quality'),
        metrics_count: Array.isArray(row.metrics_config) ? row.metrics_config.length : 0,
        feedback_pros: row.feedback_pros || '',
        feedback_cons: row.feedback_cons || '',
        feedback_recommendations: row.feedback_recommendations || '',
      }
    })

    let agentQuery = db
      .from('evaluation_reports')
      .select(`
        report_id,
        created_at,
        deck_id,
        average_score,
        reviewer_count,
        decision,
        evaluation_jobs!inner (
          status,
          model_snapshot,
          rubric_snapshot
        ),
        decks!inner (
          deck_id,
          version,
          branch_name,
          branch_order,
          created_at,
          status,
          cohort_id,
          team_id,
          teams (
            team_id,
            team_name,
            track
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
          pros,
          cons,
          recommendations,
          reviewer_rubric_evaluations (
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
            error
          ),
          created_at,
          judges (
            judge_id,
            name
          )
        )
      `, { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('report_id', { ascending: false })
      .eq('evaluation_jobs.status', 'completed')

    if (cohortId) {
      agentQuery = agentQuery.eq('decks.cohort_id', cohortId)
    }

    const agentData = await readExportPages<AgentReportRow>((from, to) => agentQuery.range(from, to), 'report_id')

    const agentRows: FlatRow[] = []
    const reviewerIds = new Set<string>()
    for (const report of agentData) {
      const deck = asSingle(report.decks)
      const team = asSingle(deck?.teams)
      const job = asSingle(report.evaluation_jobs)
      const judgeOwned = isJudgeOwnedModelSnapshot(job?.model_snapshot)
      const metrics = job?.rubric_snapshot?.metrics
      const reviewers = report.reviewer_evaluations || []
      if (!Number.isSafeInteger(report.reviewer_count) || report.reviewer_count < 0 || !Array.isArray(reviewers) || reviewers.length !== report.reviewer_count) {
        throw new Error('Reviewer export coverage unavailable')
      }
      for (const reviewer of reviewers) {
        if (!reviewer.reviewer_evaluation_id || reviewerIds.has(reviewer.reviewer_evaluation_id)) throw new Error('Reviewer export rows overlap')
        reviewerIds.add(reviewer.reviewer_evaluation_id)
      }
      const label = versionLabel(deck?.branch_name, deck?.branch_order, deck?.version)

      for (const reviewer of reviewers) {
        const judge = asSingle(reviewer.judges)
        const criteria = reviewer.criterion_scores || {}
        const judgeId = reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : '')
        const rubricRows = reviewer.reviewer_rubric_evaluations || []
        const rubricScores = Object.fromEntries(rubricRows.map((rubric) => [
          rubric.rubric_id,
          rubric.overall_score ?? null,
        ]))

        agentRows.push({
          result_source: 'agent',
          report_id: report.report_id,
          evaluation_id: reviewer.reviewer_evaluation_id,
          created_at: reviewer.created_at || report.created_at,
          deck_created_at: deck?.created_at || '',
          team_id: deck?.team_id || '',
          team_name: team?.team_name || 'Unknown Team',
          track: team?.track || 'General',
          deck_id: deck?.deck_id || report.deck_id || '',
          deck_version: label,
          deck_legacy_version: deck?.version || '',
          submission_version_name: deck?.branch_name || '',
          submission_version_order: deck?.branch_order || '',
          submission_version_label: label,
          deck_status: deck?.status || '',
          assignment_id: '',
          panel_name: 'Agent reviewer panel',
          judge_id: judgeId,
          judge_name: judge?.name || reviewer.judge_snapshot?.name || 'Reviewer',
          llm_model: job?.model_snapshot?.reviewer || '',
          overall_score: judgeOwned ? '' : Number(reviewer.overall_score || 0),
          pass_fail: judgeOwned ? '' : reviewer.pass_fail ? 'PASS' : 'FAIL',
          recommend_vote: judgeOwned ? '' : reviewer.recommend_vote || (reviewer.pass_fail ? 'Y' : 'N'),
          duration_sec: '',
          score_investor_readiness: scoreFrom(criteria, 'investor_readiness'),
          score_evidence_traction: scoreFrom(criteria, 'evidence_traction'),
          score_narrative_emotion: scoreFrom(criteria, 'narrative_emotion'),
          score_risk_execution: scoreFrom(criteria, 'risk_execution'),
          score_visual_deck_quality: scoreFrom(criteria, 'visual_deck_quality'),
          metrics_count: Array.isArray(metrics) ? metrics.length : 0,
          feedback_pros: joinList(reviewer.pros),
          feedback_cons: joinList(reviewer.cons),
          feedback_recommendations: joinList(reviewer.recommendations),
          gemini_rubric_scores: rubricRows.length ? JSON.stringify(rubricScores) : '',
          gemini_rubric_rows: rubricRows.length ? JSON.stringify(rubricRows) : '',
        })
      }
    }

    const rows = [...legacyRows, ...agentRows].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )

    const headers = [
      'result_source',
      'report_id',
      'evaluation_id',
      'created_at',
      'deck_created_at',
      'team_id',
      'team_name',
      'track',
      'deck_id',
      'deck_version',
      'deck_legacy_version',
      'submission_version_name',
      'submission_version_order',
      'submission_version_label',
      'deck_status',
      'assignment_id',
      'panel_name',
      'judge_id',
      'judge_name',
      'llm_model',
      'overall_score',
      'pass_fail',
      'recommend_vote',
      'duration_sec',
      'score_investor_readiness',
      'score_evidence_traction',
      'score_narrative_emotion',
      'score_risk_execution',
      'score_visual_deck_quality',
      'metrics_count',
      'feedback_pros',
      'feedback_cons',
      'feedback_recommendations',
      'gemini_rubric_scores',
      'gemini_rubric_rows',
    ]

    const csv = [
      headers.map(csvHeader).join(','),
      ...rows.map((row) =>
        headers
          .map(key => csvCell((row as unknown as Record<string, unknown>)[key]))
          .join(',')
      ),
    ].join('\n')

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${cohortId ? 'team-evaluations' : 'bulk-evaluations'}-${new Date().toISOString().split('T')[0]}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error: unknown) {
    console.error('Bulk export failed:', error)
    return NextResponse.json({ error: 'Export unavailable or incomplete. Retry or narrow the selection.' }, { status: 503 })
  }
}
