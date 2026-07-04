import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

/**
 * GET /api/user/decks/:id/results
 * Return owned deck details + evaluations for entrepreneur.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { id } = await params

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select(`
        deck_id,
        version,
        status,
        file_url,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        teams (
          team_name
        )
      `)
      .eq('deck_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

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
        llm_model,
        criterion_scores,
        metrics_config,
        assignments!inner (
          assignment_id,
          panel_name,
          status,
          judge_id,
          judges (
            judge_id,
            name,
            role_label
          )
        )
      `)
      .eq('assignments.deck_id', id)
      .order('created_at', { ascending: false })

    if (evaluationsError) {
      return NextResponse.json({ error: 'Failed to fetch evaluations' }, { status: 500 })
    }

    const { data: assignments, error: assignmentsError } = await db
      .from('assignments')
      .select(`
        assignment_id,
        status,
        panel_name,
        judge_id,
        judges (
          judge_id,
          name,
          role_label
        )
      `)
      .eq('deck_id', id)

    if (assignmentsError) {
      return NextResponse.json({ error: 'Failed to fetch assignments' }, { status: 500 })
    }

    return NextResponse.json({
      deck,
      evaluations: evaluations || [],
      assignments: assignments || [],
    })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch deck results' }, { status: 500 })
  }
}
