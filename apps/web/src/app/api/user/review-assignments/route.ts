import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'

const assignmentStatuses = new Set(['pending', 'evaluating', 'completed', 'failed'])

function parseNonNegativeInt(value: string | null): number | null {
  if (value === null) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) return null
  return parsed
}

function parsePositiveInt(value: string | null): number | null {
  const parsed = parseNonNegativeInt(value)
  return parsed && parsed > 0 ? parsed : null
}

/**
 * GET /api/user/review-assignments
 * List human-review assignments owned by the logged-in user.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const searchParams = new URL(request.url).searchParams
    const status = searchParams.get('status')
    const limit = parsePositiveInt(searchParams.get('limit'))
    const offset = parseNonNegativeInt(searchParams.get('offset')) ?? 0

    let query = db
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
          content_type,
          source_type,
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

    if (status && assignmentStatuses.has(status)) {
      query = query.eq('status', status)
    }

    if (limit) {
      query = query.range(offset, offset + limit - 1)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data || [] })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch evaluator assignments' }, { status: 500 })
  }
}
