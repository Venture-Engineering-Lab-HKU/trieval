import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { normalizeRoles } from '@/lib/auth'
import { assertCohortOwnership } from '@/lib/cohort-utils'

/**
 * GET /api/admin/human-assignments?deck_id=<uuid>
 * List human assignments, optionally filtered by deck.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const deckId = request.nextUrl.searchParams.get('deck_id')

    let query = db
      .from('assignments')
      .select(`
        assignment_id,
        deck_id,
        panel_name,
        status,
        assignment_type,
        evaluator_user_id,
        assigned_by_user_id,
        assigned_at
      `)
      .eq('assignment_type', 'human')
      .order('assigned_at', { ascending: false })

    if (deckId) {
      query = query.eq('deck_id', deckId)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data || [] })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch human assignments' }, { status: 500 })
  }
}

/**
 * POST /api/admin/human-assignments
 * Body: { deck_id, evaluator_user_id, panel_name? }
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const {
      deck_id,
      evaluator_user_id,
      panel_name,
    }: {
      deck_id?: string
      evaluator_user_id?: string
      panel_name?: string
    } = body

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    if (!evaluator_user_id) {
      return NextResponse.json({ error: 'evaluator_user_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('deck_id, status, cohort_id')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    if (auth.role !== 'super_admin') {
      if (!deck.cohort_id) {
        return NextResponse.json({ error: 'Cannot assign evaluators to an independent submission' }, { status: 400 })
      }
      const owned = await assertCohortOwnership(deck.cohort_id, auth.user.id, db)
      if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: evaluator, error: evaluatorError } = await db
      .from('profiles')
      .select('user_id, role, roles, is_active')
      .eq('user_id', evaluator_user_id)
      .single()

    if (evaluatorError || !evaluator) {
      return NextResponse.json({ error: 'Evaluator profile not found' }, { status: 404 })
    }

    if (!normalizeRoles(evaluator.roles, evaluator.role).includes('evaluator') || !evaluator.is_active) {
      return NextResponse.json({ error: 'Selected user is not an active evaluator' }, { status: 400 })
    }

    if (deck.cohort_id) {
      const { data: member } = await db
        .from('cohort_members')
        .select('cohort_member_id')
        .eq('cohort_id', deck.cohort_id)
        .eq('user_id', evaluator_user_id)
        .eq('role', 'evaluator')
        .maybeSingle()

      if (!member) {
        return NextResponse.json({ error: 'Evaluator is not a member of this team' }, { status: 400 })
      }
    }

    const { data: existing } = await db
      .from('assignments')
      .select('assignment_id')
      .eq('deck_id', deck_id)
      .eq('assignment_type', 'human')
      .eq('evaluator_user_id', evaluator_user_id)
      .maybeSingle()

    if (existing?.assignment_id) {
      return NextResponse.json({ error: 'Evaluator is already assigned to this deck' }, { status: 409 })
    }

    const { data: inserted, error: assignError } = await db
      .from('assignments')
      .insert({
        deck_id,
        assignment_type: 'human',
        evaluator_user_id,
        assigned_by_user_id: auth.user.id,
        panel_name: panel_name?.trim() || null,
        status: 'pending',
        cohort_id: deck.cohort_id ?? null,
      })
      .select('assignment_id')
      .single()

    if (assignError || !inserted?.assignment_id) {
      return NextResponse.json({ error: 'Failed to create human assignment' }, { status: 500 })
    }

    if (deck.status === 'uploaded') {
      await db
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', deck_id)
    }

    return NextResponse.json({ success: true, assignment_id: inserted.assignment_id }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create human assignment' }, { status: 500 })
  }
}
