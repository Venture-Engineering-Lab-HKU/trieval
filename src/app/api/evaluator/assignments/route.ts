import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

/**
 * GET /api/evaluator/assignments
 * List assignments for the logged-in evaluator.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['evaluator'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data, error } = await db
      .from('assignments')
      .select(`
        assignment_id,
        deck_id,
        panel_name,
        status,
        assigned_at,
        assignment_type,
        decks (
          deck_id,
          version,
          status,
          file_url,
          requested_evaluation_mode,
          created_at,
          teams (
            team_name
          )
        )
      `)
      .eq('assignment_type', 'human')
      .eq('evaluator_user_id', auth.user.id)
      .order('assigned_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data || [] })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch evaluator assignments' }, { status: 500 })
  }
}
