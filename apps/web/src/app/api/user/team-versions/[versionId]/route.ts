import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'

type DeckRow = {
  deck_id: string
  team_id: string
  cohort_id?: string | null
  submitted_by_user_id?: string | null
  status: string
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const auth = await requireRole(request, ['user', 'entrepreneur', ...adminRoles()])
  if ('response' in auth) return auth.response

  try {
    const { versionId } = await params
    const { data: deck, error: deckError } = await auth.supabase
      .from('decks')
      .select('deck_id, team_id, cohort_id, submitted_by_user_id, status')
      .eq('deck_id', versionId)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Version not found' }, { status: 404 })
    }

    const version = deck as DeckRow

    if (version.status === 'evaluating') {
      return NextResponse.json(
        { error: 'This version is currently being evaluated. Wait for it to finish before removing it.' },
        { status: 409 }
      )
    }

    if (auth.role !== 'super_admin' && version.submitted_by_user_id !== auth.user.id) {
      if (version.cohort_id) {
        const owned = await assertCohortOwnership(version.cohort_id, auth.user.id, auth.supabase)
        if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      } else {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const { error: deleteError } = await auth.supabase
      .from('decks')
      .delete()
      .eq('deck_id', versionId)

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Failed to remove version' }, { status: 500 })
  }
}
