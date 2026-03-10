import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { asSingle, fetchComparisonGroupSummary } from '@/lib/comparison-groups'

type DetailedRow = {
  evaluation_id: string
  created_at: string
  group_id: string
  group_name: string
  deck_id: string
  deck_version: string
  deck_status: string
  team_id: string
  team_name: string
  assignment_id: string
  panel_name: string
  judge_id: string
  judge_name: string
  llm_model: string
  overall_score: number
  pass_fail: string
  recommend_vote: string
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['admin'])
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
              team_name
            )
          )
        )
      `)
      .in('assignments.deck_id', deckIds)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const detailedRows: DetailedRow[] = (data || []).map((row) => {
      const assignment = asSingle(row.assignments)
      const deck = asSingle(assignment?.decks)
      const team = asSingle(deck?.teams)
      const judge = asSingle(assignment?.judges)
      const vote = row.recommend_vote || (row.pass_fail ? 'Y' : 'N')

      return {
        evaluation_id: row.evaluation_id,
        created_at: row.created_at,
        group_id: summary.group.group_id,
        group_name: summary.group.name,
        deck_id: deck?.deck_id || '',
        deck_version: deck?.version || '',
        deck_status: deck?.status || '',
        team_id: deck?.team_id || '',
        team_name: team?.team_name || 'Unknown Team',
        assignment_id: assignment?.assignment_id || '',
        panel_name: assignment?.panel_name || '',
        judge_id: assignment?.judge_id || '',
        judge_name: judge?.name || '',
        llm_model: row.llm_model || summary.group.llm_provider,
        overall_score: Number(row.overall_score || 0),
        pass_fail: row.pass_fail ? 'PASS' : 'FAIL',
        recommend_vote: vote,
        feedback_pros: row.feedback_pros || '',
        feedback_cons: row.feedback_cons || '',
        feedback_recommendations: row.feedback_recommendations || '',
      }
    })

    const headers = [
      'evaluation_id',
      'created_at',
      'group_id',
      'group_name',
      'deck_id',
      'deck_version',
      'deck_status',
      'team_id',
      'team_name',
      'assignment_id',
      'panel_name',
      'judge_id',
      'judge_name',
      'llm_model',
      'overall_score',
      'pass_fail',
      'recommend_vote',
      'feedback_pros',
      'feedback_cons',
      'feedback_recommendations',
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
