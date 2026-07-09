import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { assertCohortOwnership, canAccessDeck, getAdminCohortIds } from '@/lib/workspace/cohort-utils'

/**
 * GET /api/admin/human-assignments?deck_id=<uuid>
 * List human assignments, optionally filtered by deck.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = createServiceRoleClient() || auth.supabase

  try {
    const deckId = request.nextUrl.searchParams.get('deck_id')
    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const role = normalizeAppRole(profile.role)

    if (deckId) {
      const { data: deck, error: deckError } = await db
        .from('decks')
        .select('deck_id, cohort_id, submitted_by_user_id')
        .eq('deck_id', deckId)
        .single()

      if (deckError || !deck) {
        return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
      }

      const [{ data: membership }, canAccess] = await Promise.all([
        deck.cohort_id
          ? db
              .from('cohort_members')
              .select('cohort_member_id')
              .eq('cohort_id', deck.cohort_id)
              .eq('user_id', auth.user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        canAccessDeck({
          authRole: role,
          authUserId: auth.user.id,
          submittedByUserId: deck.submitted_by_user_id,
          cohortId: deck.cohort_id,
          db,
        }),
      ])

      if (!canAccess && !membership) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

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
        cohort_id,
        assigned_at
      `)
      .eq('assignment_type', 'human')
      .order('assigned_at', { ascending: false })

    if (deckId) {
      query = query.eq('deck_id', deckId)
    } else if (role !== 'super_admin') {
      const [managedCohortIds, { data: memberCohorts }] = await Promise.all([
        getAdminCohortIds(auth.user.id, role, db),
        db
          .from('cohort_members')
          .select('cohort_id')
          .eq('user_id', auth.user.id),
      ])
      const cohortIds = Array.from(new Set([
        ...(managedCohortIds ?? []),
        ...(memberCohorts ?? []).map((row) => row.cohort_id),
      ].filter(Boolean)))

      const clauses = [
        `evaluator_user_id.eq.${auth.user.id}`,
        `assigned_by_user_id.eq.${auth.user.id}`,
        ...(cohortIds.length > 0 ? [`cohort_id.in.(${cohortIds.join(',')})`] : []),
      ]
      query = query.or(clauses.join(','))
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
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = createServiceRoleClient() || auth.supabase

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
      .select('deck_id, status, cohort_id, submitted_by_user_id')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    const { data: requesterProfile, error: requesterProfileError } = await db
      .from('profiles')
      .select('user_id, role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (requesterProfileError || !requesterProfile?.is_active) {
      return NextResponse.json({ error: 'Forbidden: requester profile not found or inactive' }, { status: 403 })
    }

    const requesterRole = normalizeAppRole(requesterProfile.role)
    const ownsCohort = deck.cohort_id
      ? await assertCohortOwnership(deck.cohort_id, auth.user.id, db)
      : false
    const ownsIndependentSubmission = !deck.cohort_id && deck.submitted_by_user_id === auth.user.id
    const { data: requesterMembership } = deck.cohort_id
      ? await db
          .from('cohort_members')
          .select('cohort_member_id')
          .eq('cohort_id', deck.cohort_id)
          .eq('user_id', auth.user.id)
          .maybeSingle()
      : { data: null }
    const isSelfAssignment = evaluator_user_id === auth.user.id
    const canAssignImmediately =
      requesterRole === 'super_admin' ||
      ownsCohort ||
      ownsIndependentSubmission ||
      (isSelfAssignment && (!!requesterMembership || deck.submitted_by_user_id === auth.user.id))

    const { data: evaluator, error: evaluatorError } = await db
      .from('profiles')
      .select('user_id, role, roles, is_active')
      .eq('user_id', evaluator_user_id)
      .single()

    if (evaluatorError || !evaluator) {
      return NextResponse.json({ error: 'Evaluator profile not found' }, { status: 404 })
    }

    if (!evaluator.is_active) {
      return NextResponse.json({ error: 'Selected user is not active' }, { status: 400 })
    }

    if (canAssignImmediately && deck.cohort_id) {
      const { data: member } = await db
        .from('cohort_members')
        .select('cohort_member_id')
        .eq('cohort_id', deck.cohort_id)
        .eq('user_id', evaluator_user_id)
        .maybeSingle()

      if (!member) {
        return NextResponse.json({ error: 'Selected user is not a member of this team' }, { status: 400 })
      }
    }

    if (!canAssignImmediately) {
      const canRequest = await canAccessDeck({
        authRole: requesterRole,
        authUserId: auth.user.id,
        submittedByUserId: deck.submitted_by_user_id,
        cohortId: deck.cohort_id,
        db,
      })

      if (!canRequest && !requesterMembership) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }

      const { data: existingRequest, error: existingRequestError } = await db
        .from('human_assignment_requests')
        .select('request_id, status')
        .eq('deck_id', deck_id)
        .eq('evaluator_user_id', evaluator_user_id)
        .eq('requested_by_user_id', auth.user.id)
        .eq('status', 'pending')
        .maybeSingle()

      if (existingRequestError) {
        return NextResponse.json({ error: existingRequestError.message }, { status: 500 })
      }

      if (existingRequest?.request_id) {
        return NextResponse.json({
          success: true,
          approval_required: true,
          request_id: existingRequest.request_id,
          existing: true,
        }, { status: 202 })
      }

      const { data: requestRow, error: requestError } = await db
        .from('human_assignment_requests')
        .insert({
          deck_id,
          cohort_id: deck.cohort_id ?? null,
          evaluator_user_id,
          requested_by_user_id: auth.user.id,
          panel_name: panel_name?.trim() || null,
          status: 'pending',
        })
        .select('request_id')
        .single()

      if (requestError || !requestRow?.request_id) {
        return NextResponse.json({ error: requestError?.message || 'Failed to request human assignment approval' }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        approval_required: true,
        request_id: requestRow.request_id,
      }, { status: 202 })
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
