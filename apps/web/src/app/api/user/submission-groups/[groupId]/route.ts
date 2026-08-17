import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'

/** Attach already-created deck rows when a submission is resumed in a browser. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const { groupId } = await params
    const body = await request.json().catch(() => ({}))
    const deckIds = Array.isArray(body?.deck_ids)
      ? body.deck_ids.filter((value: unknown): value is string => typeof value === 'string')
      : []
    if (deckIds.length === 0) return NextResponse.json({ error: 'At least one deck ID is required' }, { status: 400 })

    const { data: group } = await auth.supabase
      .from('submission_groups')
      .select('submission_group_id')
      .eq('submission_group_id', groupId)
      .eq('owner_user_id', auth.user.id)
      .maybeSingle()
    if (!group) return NextResponse.json({ error: 'Submission group not found' }, { status: 404 })

    // The user-scoped client may not have a general deck UPDATE policy. The
    // group and every deck ID were verified against the authenticated owner
    // above, so use the server-side client only for this narrow association.
    const writeDb = createServiceRoleClient() || auth.supabase
    const { data: updated, error } = await writeDb
      .from('decks')
      .update({ submission_group_id: groupId })
      .in('deck_id', deckIds)
      .eq('submitted_by_user_id', auth.user.id)
      .select('deck_id')

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ updated_deck_ids: (updated || []).map((row) => row.deck_id) })
  } catch {
    return NextResponse.json({ error: 'Could not attach submissions to the batch' }, { status: 500 })
  }
}
