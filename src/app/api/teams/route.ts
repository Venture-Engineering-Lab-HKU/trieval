import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'

/**
 * GET /api/teams
 * Get all teams (admin-only)
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data, error } = await db
      .from('teams')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching teams:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    console.error('Error in teams API:', error)
    return NextResponse.json({ error: 'Failed to fetch teams' }, { status: 500 })
  }
}
