import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'
import { getAdminCohortIds } from '@/lib/workspace/cohort-utils'

// GET /api/cohorts — list every team the requester manages or has joined.
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const { data: profile } = await auth.supabase
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (!profile?.is_active) {
      return NextResponse.json({ cohorts: [] })
    }

    const role = normalizeAppRole(profile.role)
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status') ?? 'active'
    const includeMemberships = searchParams.get('scope') === 'accessible'

    let managedCohortIds: string[] | null = null
    const membershipRoles = new Map<string, string>()

    if (role !== 'super_admin') {
      const [managedIds, membershipsResult] = await Promise.all([
        getAdminCohortIds(auth.user.id, role, auth.supabase),
        includeMemberships
          ? auth.supabase
              .from('cohort_members')
              .select('cohort_id, role')
              .eq('user_id', auth.user.id)
          : Promise.resolve({ data: [], error: null }),
      ])

      if (membershipsResult.error) {
        console.error('[GET /api/cohorts memberships]', membershipsResult.error)
        return NextResponse.json({ error: 'Failed to load team memberships' }, { status: 500 })
      }

      managedCohortIds = managedIds ?? []
      for (const membership of membershipsResult.data ?? []) {
        if (membership.cohort_id && !membershipRoles.has(membership.cohort_id)) {
          membershipRoles.set(membership.cohort_id, membership.role)
        }
      }
    }

    const accessibleCohortIds = role === 'super_admin'
      ? null
      : Array.from(new Set([
          ...(managedCohortIds ?? []),
          ...membershipRoles.keys(),
        ]))

    if (accessibleCohortIds?.length === 0) {
      return NextResponse.json({ cohorts: [] })
    }

    const readDb = createServiceRoleClient() ?? auth.supabase
    let query = readDb
      .from('cohorts')
      .select(`
        cohort_id,
        name,
        description,
        program_type,
        status,
        created_by,
        admin_user_id,
        evaluation_mode_policy,
        locked_evaluation_mode,
        submission_opens_at,
        submission_closes_at,
        created_at,
        updated_at
      `)
      .order('created_at', { ascending: false })

    if (status !== 'all') {
      query = query.eq('status', status)
    }

    if (accessibleCohortIds) {
      query = query.in('cohort_id', accessibleCohortIds)
    }

    const { data, error } = await query

    if (error) {
      console.error('[GET /api/cohorts]', error)
      return NextResponse.json({ error: 'Failed to load teams' }, { status: 500 })
    }

    const rows = data ?? []
    const cohortIds = rows.map((row) => row.cohort_id).filter(Boolean)
    const memberCounts = new Map<string, number>()

    if (cohortIds.length > 0) {
      const { data: members, error: membersError } = await readDb
        .from('cohort_members')
        .select('cohort_id')
        .in('cohort_id', cohortIds)

      if (membersError) {
        console.error('[GET /api/cohorts member counts]', membersError)
      } else {
        for (const member of members ?? []) {
          memberCounts.set(member.cohort_id, (memberCounts.get(member.cohort_id) ?? 0) + 1)
        }
      }
    }

    const managedIds = new Set(managedCohortIds ?? [])
    const cohorts = rows.map((row) => {
      const canManage = role === 'super_admin' || managedIds.has(row.cohort_id)
      return {
        ...row,
        member_count: memberCounts.get(row.cohort_id) ?? 0,
        can_manage: canManage,
        access_role: role === 'super_admin'
          ? 'super_admin'
          : canManage
            ? 'team_admin'
            : membershipRoles.get(row.cohort_id) ?? 'member',
      }
    })

    return NextResponse.json({ cohorts })
  } catch (error) {
    console.error('[GET /api/cohorts]', error)
    return NextResponse.json({ error: 'Failed to load teams' }, { status: 500 })
  }
}

// POST /api/cohorts — create a new cohort
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  try {
    const body = await workspaceRequestBody(request)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return NextResponse.json({ error: 'name is required' }, { status: 400 })
    const result = await workspaceCommand(auth.supabase, 'create_workspace_cohort', { p_command: {
      name, description: typeof body.description === 'string' ? body.description.trim() || null : null,
      program_type: body.program_type ?? null, admin_user_id: body.admin_user_id ?? null,
      evaluation_mode_policy: body.evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice',
      locked_evaluation_mode: ['ai', 'human', 'hybrid'].includes(String(body.locked_evaluation_mode)) ? body.locked_evaluation_mode : null,
      submission_opens_at: body.submission_opens_at || null, submission_closes_at: body.submission_closes_at || null,
    } }, 'cohort')
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
