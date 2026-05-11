import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { normalizeRoles } from '@/lib/auth'

/**
 * GET /api/admin/evaluators
 * List active evaluator profiles for assignment.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    if (auth.role !== 'super_admin') {
      const { data: directCohorts } = await db
        .from('cohorts')
        .select('cohort_id')
        .eq('admin_user_id', auth.user.id)

      const { data: adminCohorts } = await db
        .from('cohort_admins')
        .select('cohort_id')
        .eq('user_id', auth.user.id)

      const cohortIds = [
        ...(directCohorts || []).map((row) => row.cohort_id),
        ...(adminCohorts || []).map((row) => row.cohort_id),
      ].filter((id, index, list) => id && list.indexOf(id) === index)

      if (cohortIds.length === 0) {
        return NextResponse.json({ data: [] })
      }

      const { data, error } = await db
        .from('cohort_members')
        .select(`
          user_id,
          profiles!cohort_members_user_id_fkey(user_id, role, roles, full_name, organization, expertise, is_active, created_at),
          cohorts!inner(cohort_id)
        `)
        .eq('role', 'evaluator')
        .in('cohort_id', cohortIds)

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      const evaluators = (data || [])
        .map((row) => Array.isArray(row.profiles) ? row.profiles[0] : row.profiles)
        .filter((profile) => profile?.is_active)

      return NextResponse.json({ data: evaluators })
    }

    const { data, error } = await db
      .from('profiles')
      .select('user_id, role, roles, full_name, organization, expertise, is_active, created_at')
      .eq('is_active', true)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const evaluators = (data || []).filter((profile) =>
      normalizeRoles(profile.roles, profile.role).includes('evaluator')
    )
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL

    // Optional enrichment: map evaluator user_id -> auth email when service key is configured.
    if (!serviceRoleKey || !supabaseUrl || evaluators.length === 0) {
      return NextResponse.json({ data: evaluators })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    const { data: usersPayload, error: usersError } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    })

    if (usersError) {
      return NextResponse.json({ data: evaluators })
    }

    const emailById = new Map<string, string | undefined>(
      (usersPayload?.users || []).map((user) => [user.id, user.email])
    )

    const enriched = evaluators.map((row) => ({
      ...row,
      email: emailById.get(row.user_id) || null,
    }))

    return NextResponse.json({ data: enriched })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch evaluators' }, { status: 500 })
  }
}
