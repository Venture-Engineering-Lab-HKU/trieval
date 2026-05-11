import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

type RouteParams = { params: Promise<{ id: string; memberId: string }> }

// DELETE /api/cohorts/[id]/members/[memberId]
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id, memberId } = await params

  const { error } = await auth.supabase
    .from('cohort_members')
    .delete()
    .eq('cohort_id', id)
    .eq('cohort_member_id', memberId)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
