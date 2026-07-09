import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'

type RouteParams = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const db = createServiceRoleClient() || auth.supabase

  try {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const action = body?.action === 'reject' ? 'reject' : 'approve'
    const decisionNote = typeof body?.decision_note === 'string' ? body.decision_note.trim() : null

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: requestRow, error: requestError } = await db
      .from('human_assignment_requests')
      .select('request_id, deck_id, cohort_id, evaluator_user_id, requested_by_user_id, panel_name, status')
      .eq('request_id', id)
      .single()

    if (requestError || !requestRow) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    }

    if (requestRow.status !== 'pending') {
      return NextResponse.json({ error: 'This request has already been decided' }, { status: 409 })
    }

    const role = normalizeAppRole(profile.role)
    const canDecide = role === 'super_admin' ||
      (requestRow.cohort_id
        ? await assertCohortOwnership(requestRow.cohort_id, auth.user.id, db)
        : requestRow.requested_by_user_id === auth.user.id)

    if (!canDecide) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (action === 'reject') {
      const { error: updateError } = await db
        .from('human_assignment_requests')
        .update({
          status: 'rejected',
          approved_by_user_id: auth.user.id,
          decided_at: new Date().toISOString(),
          decision_note: decisionNote,
        })
        .eq('request_id', id)

      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 500 })
      }

      return NextResponse.json({ success: true, status: 'rejected' })
    }

    const { data: existingAssignment } = await db
      .from('assignments')
      .select('assignment_id')
      .eq('deck_id', requestRow.deck_id)
      .eq('assignment_type', 'human')
      .eq('evaluator_user_id', requestRow.evaluator_user_id)
      .maybeSingle()

    let assignmentId = existingAssignment?.assignment_id
    if (!assignmentId) {
      const { data: inserted, error: insertError } = await db
        .from('assignments')
        .insert({
          deck_id: requestRow.deck_id,
          assignment_type: 'human',
          evaluator_user_id: requestRow.evaluator_user_id,
          assigned_by_user_id: auth.user.id,
          panel_name: requestRow.panel_name || null,
          status: 'pending',
          cohort_id: requestRow.cohort_id ?? null,
        })
        .select('assignment_id')
        .single()

      if (insertError || !inserted?.assignment_id) {
        return NextResponse.json({ error: insertError?.message || 'Failed to create human assignment' }, { status: 500 })
      }

      assignmentId = inserted.assignment_id

      await db
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', requestRow.deck_id)
        .eq('status', 'uploaded')
    }

    const { error: updateError } = await db
      .from('human_assignment_requests')
      .update({
        status: 'approved',
        approved_by_user_id: auth.user.id,
        assignment_id: assignmentId,
        decided_at: new Date().toISOString(),
        decision_note: decisionNote,
      })
      .eq('request_id', id)

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, status: 'approved', assignment_id: assignmentId })
  } catch {
    return NextResponse.json({ error: 'Failed to update human assignment request' }, { status: 500 })
  }
}
