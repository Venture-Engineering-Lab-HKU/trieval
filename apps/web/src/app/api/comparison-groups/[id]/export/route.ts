import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { asSingle, fetchComparisonGroupSummary } from '@/lib/workspace/comparison-groups'

type MetricConfigItem = {
  id?: unknown
}

type EvaluationExportRow = {
  evaluation_id: string
  created_at: string
  llm_model?: string | null
  overall_score?: number | null
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, unknown> | null
  metrics_config?: MetricConfigItem[] | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  comments?: string | null
  rejection_reasons?: string[] | null
  assignments?: {
    assignment_id?: string
    panel_name?: string
    judge_id?: string
    judges?: { judge_id?: string; name?: string } | { judge_id?: string; name?: string }[]
    decks?: {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    } | {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    }[]
  } | {
    assignment_id?: string
    panel_name?: string
    judge_id?: string
    judges?: { judge_id?: string; name?: string } | { judge_id?: string; name?: string }[]
    decks?: {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    } | {
      deck_id?: string
      version?: string
      status?: string
      team_id?: string
      teams?: { team_name?: string; track?: string } | { team_name?: string; track?: string }[]
    }[]
  }[]
}

function csvEscape(value: unknown): string {
  const text = value == null ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')
}

function scoreFrom(criteria: Record<string, unknown> | null | undefined, key: string): number | '' {
  if (!criteria || typeof criteria !== 'object') return ''
  const raw = criteria[key]
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(parsed) ? parsed : ''
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Group id is required' }, { status: 400 })
    }

    const exportType = request.nextUrl.searchParams.get('type') || 'summary'

    const summary = await fetchComparisonGroupSummary(db, id)
    if (!summary) {
      return NextResponse.json({ error: 'Comparison group not found' }, { status: 404 })
    }

    if (exportType === 'summary') {
      const headers = [
        'rank',
        'team_name',
        'deck_id',
        'version',
        'status',
        'evaluations_count',
        'average_score',
        'pass_votes',
        'fail_votes',
        'pass_rate',
        'created_at',
      ]

      const rows = summary.decks.map((deck) => ({
        rank: deck.rank || '',
        team_name: deck.team_name,
        deck_id: deck.deck_id,
        version: deck.version,
        status: deck.status,
        evaluations_count: deck.evaluations_count,
        average_score: deck.average_score ?? '',
        pass_votes: deck.pass_votes,
        fail_votes: deck.fail_votes,
        pass_rate: deck.pass_rate,
        created_at: deck.created_at,
      }))

      const csv = toCsv(headers, rows)
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="comparison-group-${id}-summary.csv"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    const deckIds = summary.decks.map((deck) => deck.deck_id)
    if (deckIds.length === 0) {
      return new NextResponse('', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="comparison-group-${id}-detailed.csv"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    const { data, error } = await db
      .from('evaluations')
      .select(`
        evaluation_id,
        created_at,
        llm_model,
        overall_score,
        pass_fail,
        recommend_vote,
        feedback_pros,
        feedback_cons,
        feedback_recommendations,
        comments,
        rejection_reasons,
        criterion_scores,
        metrics_config,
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
            status,
            team_id,
            teams (
              team_name,
              track
            )
          )
        )
      `)
      .in('assignments.deck_id', deckIds)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const rawRows = (data || []) as EvaluationExportRow[]
    const criterionIds = new Set<string>()
    const allRejectionReasons = new Set<string>()

    for (const row of rawRows) {
      const metricsConfig = Array.isArray(row.metrics_config) ? row.metrics_config : []
      for (const metric of metricsConfig) {
        if (metric && typeof metric.id === 'string' && metric.id.trim()) {
          criterionIds.add(metric.id.trim())
        }
      }
      const criterionScores =
        row.criterion_scores && typeof row.criterion_scores === 'object'
          ? row.criterion_scores
          : {}
      for (const key of Object.keys(criterionScores)) {
        if (key.trim()) criterionIds.add(key.trim())
      }
      const reasons = Array.isArray(row.rejection_reasons) ? row.rejection_reasons : []
      for (const reason of reasons) {
        if (typeof reason === 'string' && reason.trim()) allRejectionReasons.add(reason.trim())
      }
    }

    const sortedCriterionIds = Array.from(criterionIds).sort((a, b) => a.localeCompare(b))
    const criterionHeaders = sortedCriterionIds.map((criterionId) => `score_${criterionId}`)
    const sortedRejectionReasons = Array.from(allRejectionReasons).sort((a, b) => a.localeCompare(b))

    const detailedRows = rawRows.map((row) => {
      const assignment = asSingle(row.assignments)
      const deck = asSingle(assignment?.decks)
      const team = asSingle(deck?.teams)
      const judge = asSingle(assignment?.judges)
      const vote = row.recommend_vote || (row.pass_fail ? 'Y' : 'N')
      const criterionScores =
        row.criterion_scores && typeof row.criterion_scores === 'object'
          ? row.criterion_scores
          : {}
      const rowReasons = new Set(Array.isArray(row.rejection_reasons) ? row.rejection_reasons : [])

      const dynamicScores = Object.fromEntries(
        sortedCriterionIds.map((criterionId) => [
          `score_${criterionId}`,
          scoreFrom(criterionScores, criterionId),
        ])
      )

      const dynamicRejectionReasons = Object.fromEntries(
        sortedRejectionReasons.map((reason) => [reason, rowReasons.has(reason) ? 1 : ''])
      )

      return {
        evaluation_id: row.evaluation_id,
        created_at: row.created_at,
        group_id: summary.group.group_id,
        group_name: summary.group.name,
        group_track: summary.group.track,
        deck_id: deck?.deck_id || '',
        deck_version: deck?.version || '',
        deck_status: deck?.status || '',
        team_id: deck?.team_id || '',
        team_name: team?.team_name || 'Unknown Team',
        team_track: team?.track || 'General',
        assignment_id: assignment?.assignment_id || '',
        panel_name: assignment?.panel_name || '',
        judge_id: assignment?.judge_id || '',
        judge_name: judge?.name || '',
        llm_model: row.llm_model || summary.group.llm_provider,
        overall_score: Number(row.overall_score || 0),
        total_score_100: Number((Number(row.overall_score || 0) * 10).toFixed(1)),
        pass_fail: row.pass_fail ? 'Approve' : 'Reject',
        recommend_vote: vote,
        comments: row.comments || '',
        feedback_pros: row.feedback_pros || '',
        feedback_cons: row.feedback_cons || '',
        feedback_recommendations: row.feedback_recommendations || '',
        ...dynamicScores,
        ...dynamicRejectionReasons,
        criterion_scores_json: JSON.stringify(criterionScores),
      }
    })

    const baseHeaders = [
      'evaluation_id',
      'created_at',
      'group_id',
      'group_name',
      'group_track',
      'deck_id',
      'deck_version',
      'deck_status',
      'team_id',
      'team_name',
      'team_track',
      'assignment_id',
      'panel_name',
      'judge_id',
      'judge_name',
      'llm_model',
      'overall_score',
      'total_score_100',
      'pass_fail',
      'recommend_vote',
      'comments',
      'feedback_pros',
      'feedback_cons',
      'feedback_recommendations',
    ]
    const headers = [
      ...baseHeaders,
      ...criterionHeaders,
      ...sortedRejectionReasons,
      'criterion_scores_json',
    ]

    const csv = toCsv(headers, detailedRows as Array<Record<string, unknown>>)

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="comparison-group-${id}-detailed.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Failed to export comparison group results' }, { status: 500 })
  }
}
