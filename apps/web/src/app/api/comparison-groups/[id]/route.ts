import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { fetchComparisonGroupSummary } from '@/lib/workspace/comparison-groups'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Group id is required' }, { status: 400 })
    }

    const summary = await fetchComparisonGroupSummary(db, id, { includeCategoryRankings: true })
    if (!summary) {
      return NextResponse.json({ error: 'Comparison group not found' }, { status: 404 })
    }

    return NextResponse.json(summary)
  } catch {
    return NextResponse.json({ error: 'Failed to fetch comparison group' }, { status: 500 })
  }
}
