import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { fetchComparisonGroupSummary } from '@/lib/workspace/comparison-groups'
import { comparisonSummaryCsv, comparisonDetailedCsv, type EvaluationExportRow } from '@/lib/workspace/comparison/export'
import { readExportPages } from '@/lib/exports/read-pages'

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
      const csv = comparisonSummaryCsv(summary)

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

    const query = db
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
            comparison_group_id,
            version,
            status,
            team_id,
            teams (
              team_name,
              track
            )
          )
        )
      `, { count: 'exact' })
      .eq('assignments.decks.comparison_group_id', id)
      .order('created_at', { ascending: false })
      .order('evaluation_id', { ascending: false })

    const rows = await readExportPages<EvaluationExportRow>((from, to) => query.range(from, to), 'evaluation_id')
    const csv = comparisonDetailedCsv(summary, rows)

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="comparison-group-${id}-detailed.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Comparison export unavailable or incomplete. Retry or narrow the selection.' }, { status: 503 })
  }
}
