import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

interface FlatRow {
  evaluation_id: string
  created_at: string
  team_id: string
  team_name: string
  track: string
  deck_id: string
  deck_version: string
  deck_status: string
  assignment_id: string
  panel_name: string
  judge_id: string
  judge_name: string
  llm_model: string
  overall_score: number
  pass_fail: string
  recommend_vote: string
  duration_sec: number | ''
  score_team_competency: number | ''
  score_business_development_potential: number | ''
  score_innovativeness: number | ''
  score_research_and_development: number | ''
  metrics_count: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
}

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value)
  return `"${str.replace(/"/g, '""')}"`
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

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data, error } = await db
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
            status,
            team_id,
            teams (
              team_id,
              team_name,
              track
            )
          )
        )
      `)
      .order('created_at', { ascending: false })

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Failed to fetch export rows' }, { status: 500 })
    }

    const rows: FlatRow[] = data.map((row) => {
      const assignment = asSingle(row.assignments)
      const deck = asSingle(assignment?.decks)
      const team = asSingle(deck?.teams)
      const judge = asSingle(assignment?.judges)
      const criteria = (row.criterion_scores || {}) as Record<string, unknown>

      return {
        evaluation_id: row.evaluation_id,
        created_at: row.created_at,
        team_id: deck?.team_id || '',
        team_name: team?.team_name || 'Unknown Team',
        track: team?.track || 'General',
        deck_id: deck?.deck_id || '',
        deck_version: deck?.version || '',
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
        score_team_competency: scoreFrom(criteria, 'team_competency'),
        score_business_development_potential: scoreFrom(criteria, 'business_development_potential'),
        score_innovativeness: scoreFrom(criteria, 'innovativeness'),
        score_research_and_development: scoreFrom(criteria, 'research_and_development'),
        metrics_count: Array.isArray(row.metrics_config) ? row.metrics_config.length : 0,
        feedback_pros: row.feedback_pros || '',
        feedback_cons: row.feedback_cons || '',
        feedback_recommendations: row.feedback_recommendations || '',
      }
    })

    const headers = [
      'evaluation_id',
      'created_at',
      'team_id',
      'team_name',
      'track',
      'deck_id',
      'deck_version',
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
      'score_team_competency',
      'score_business_development_potential',
      'score_innovativeness',
      'score_research_and_development',
      'metrics_count',
      'feedback_pros',
      'feedback_cons',
      'feedback_recommendations',
    ]

    const csv = [
      headers.join(','),
      ...rows.map((row) =>
        headers
          .map((key) => csvEscape((row as unknown as Record<string, unknown>)[key]))
          .join(',')
      ),
    ].join('\n')

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="bulk-evaluations-${new Date().toISOString().split('T')[0]}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error: unknown) {
    console.error('Bulk export failed:', error)
    return NextResponse.json({ error: 'Failed to export evaluations' }, { status: 500 })
  }
}
