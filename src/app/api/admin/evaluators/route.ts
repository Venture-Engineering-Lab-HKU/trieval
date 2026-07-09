import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getAdminCohortIds } from '@/lib/workspace/cohort-utils'

type EvaluatorProfile = {
  user_id: string
  role: string
  roles: unknown
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
  is_active?: boolean | null
  created_at?: string | null
  email?: string | null
}

function dedupeEvaluators(rows: EvaluatorProfile[]): EvaluatorProfile[] {
  const seen = new Set<string>()
  return rows.filter((row) => {
    if (!row?.user_id || seen.has(row.user_id)) return false
    seen.add(row.user_id)
    return true
  })
}

async function enrichEvaluatorEmails(evaluators: EvaluatorProfile[]): Promise<EvaluatorProfile[]> {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL

  if (!serviceRoleKey || !supabaseUrl || evaluators.length === 0) {
    return evaluators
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
    return evaluators
  }

  const emailById = new Map<string, string | undefined>(
    (usersPayload?.users || []).map((user) => [user.id, user.email])
  )

  return evaluators.map((row) => ({
    ...row,
    email: emailById.get(row.user_id) || null,
  }))
}

/**
 * GET /api/admin/evaluators
 * List active users who can be assigned human reviews.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const role = normalizeAppRole(profile.role)
    if (role !== 'super_admin') {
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
        .in('cohort_id', cohortIds)

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      const evaluators = dedupeEvaluators((data || [])
        .map((row) => Array.isArray(row.profiles) ? row.profiles[0] : row.profiles)
        .filter((profile) => profile?.is_active)
      )

      return NextResponse.json({ data: await enrichEvaluatorEmails(evaluators) })
    }

    const { data, error } = await db
      .from('profiles')
      .select('user_id, role, roles, full_name, organization, expertise, is_active, created_at')
      .eq('is_active', true)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const evaluators = dedupeEvaluators((data || []).filter((profile) => profile.is_active))

    return NextResponse.json({ data: await enrichEvaluatorEmails(evaluators) })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch evaluators' }, { status: 500 })
  }
}
