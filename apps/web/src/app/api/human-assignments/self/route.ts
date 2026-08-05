import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { assertCohortOwnership, canAccessDeck } from '@/lib/workspace/cohort-utils'

type DeckRow = {
  deck_id: string
  status: string
  cohort_id?: string | null
  submitted_by_user_id?: string | null
}

/**
 * POST /api/human-assignments/self
 * Body: { deck_id, panel_name? }
 *
 * Any signed-in user who can access the deck can assign themselves for
 * manual review. This is the low-friction path for human evaluation.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const serviceDb = createServiceRoleClient()
  const db = serviceDb || auth.supabase

  try {
    const body = await request.json().catch(() => ({}))
    const deckId = typeof body?.deck_id === 'string' ? body.deck_id : ''
    const panelName = typeof body?.panel_name === 'string' ? body.panel_name.trim() : ''

    if (!deckId) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('user_id, role, is_active')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden: account is inactive or missing' }, { status: 403 })
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('deck_id, status, cohort_id, submitted_by_user_id')
      .eq('deck_id', deckId)
      .maybeSingle()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    const typedDeck = deck as DeckRow
    const role = normalizeAppRole(profile.role)
    const hasDeckAccess = await canAccessDeck({
      authRole: role,
      authUserId: auth.user.id,
      submittedByUserId: typedDeck.submitted_by_user_id,
      cohortId: typedDeck.cohort_id,
      db,
    })

    const ownsCohort = typedDeck.cohort_id
      ? await assertCohortOwnership(typedDeck.cohort_id, auth.user.id, db)
      : false

    const { data: membership } = typedDeck.cohort_id
      ? await db
          .from('cohort_members')
          .select('cohort_member_id')
          .eq('cohort_id', typedDeck.cohort_id)
          .eq('user_id', auth.user.id)
          .maybeSingle()
      : { data: null }

    if (!hasDeckAccess && !ownsCohort && !membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: existing, error: existingError } = await db
      .from('assignments')
      .select('assignment_id')
      .eq('deck_id', deckId)
      .eq('assignment_type', 'human')
      .eq('evaluator_user_id', auth.user.id)
      .maybeSingle()

    if (existingError) {
      return NextResponse.json({ error: existingError.message }, { status: 500 })
    }

    if (existing?.assignment_id) {
      return NextResponse.json({
        success: true,
        assignment_id: existing.assignment_id,
        existing: true,
      })
    }

    const { data: inserted, error: insertError } = await db
      .from('assignments')
      .insert({
        deck_id: deckId,
        assignment_type: 'human',
        evaluator_user_id: auth.user.id,
        assigned_by_user_id: auth.user.id,
        panel_name: panelName || 'Self review',
        status: 'pending',
        cohort_id: typedDeck.cohort_id ?? null,
      })
      .select('assignment_id')
      .single()

    if (insertError || !inserted?.assignment_id) {
      return NextResponse.json({ error: insertError?.message || 'Failed to create human assignment' }, { status: 500 })
    }

    if (typedDeck.status === 'uploaded') {
      await db
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', deckId)
    }

    return NextResponse.json({ success: true, assignment_id: inserted.assignment_id }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to self-assign human review' }, { status: 500 })
  }
}
