import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getAdminCohortIds } from '@/lib/workspace/cohort-utils'

/**
 * GET /api/human-assignment-requests?status=pending
 * Lists assignment approval requests visible to the current user.
 * Team owners/admins see requests for teams they manage; users see their own requests.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const db = createServiceRoleClient() || auth.supabase

  try {
    const status = request.nextUrl.searchParams.get('status') || 'pending'

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const role = normalizeAppRole(profile.role)
    const cohortIds = await getAdminCohortIds(auth.user.id, role, db)

    let query = db
      .from('human_assignment_requests')
      .select(`
        request_id,
        deck_id,
        cohort_id,
        evaluator_user_id,
        requested_by_user_id,
        panel_name,
        status,
        requested_at,
        decided_at,
        decision_note,
        cohorts(name),
        decks(deck_id, branch_name, branch_order, status, teams(team_name))
      `)
      .order('requested_at', { ascending: false })

    if (status !== 'all') {
      query = query.eq('status', status)
    }

    if (cohortIds === null) {
      // super_admin sees all matching requests
    } else if (cohortIds.length > 0) {
      query = query.or(`cohort_id.in.(${cohortIds.join(',')}),requested_by_user_id.eq.${auth.user.id}`)
    } else {
      query = query.eq('requested_by_user_id', auth.user.id)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data || [] })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch human assignment requests' }, { status: 500 })
  }
}
