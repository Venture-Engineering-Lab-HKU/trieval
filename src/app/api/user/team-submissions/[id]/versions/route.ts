import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { getNextVersionName, normalizeVersionName } from '@/lib/versions/version-format'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { id: deckId } = await params
    const body = await request.json()
    const fileUrl = typeof body?.file_url === 'string' ? body.file_url.trim() : ''
    const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null
    const requestMode = isRequestMode(body?.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai'
    const contentType = parseDeckContentType(body?.content_type)

    if (!fileUrl) {
      return NextResponse.json({ error: 'File URL is required' }, { status: 400 })
    }

    const { data: sourceDeck, error: sourceDeckError } = await db
      .from('decks')
      .select('deck_id, team_id, cohort_id, submitted_by_user_id, branch_created_from_deck_id')
      .eq('deck_id', deckId)
      .single()

    if (sourceDeckError || !sourceDeck) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    if (auth.role !== 'super_admin' && sourceDeck.cohort_id) {
      const owned = await assertCohortOwnership(sourceDeck.cohort_id, auth.user.id, db)
      if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const rootDeckId = sourceDeck.branch_created_from_deck_id || sourceDeck.deck_id
    let versionsQuery = db
      .from('decks')
      .select('deck_id, branch_order, cohort_id')
      .order('branch_order', { ascending: false })

    versionsQuery = sourceDeck.team_id
      ? versionsQuery.eq('team_id', sourceDeck.team_id)
      : versionsQuery.or(`deck_id.eq.${rootDeckId},branch_created_from_deck_id.eq.${rootDeckId}`)

    const { data: existingVersions, error: versionsError } = await versionsQuery

    if (versionsError) {
      return NextResponse.json({ error: versionsError.message }, { status: 500 })
    }

    const currentCount = existingVersions?.length || 0
    const maxVersionOrder = Math.max(0, ...(existingVersions || []).map((version) => version.branch_order || 0))
    const versionOrder = maxVersionOrder + 1
    const sourceVersionId = sourceDeck.team_id ? existingVersions?.[0]?.deck_id || null : rootDeckId
    const cohortId = existingVersions?.[0]?.cohort_id || sourceDeck.cohort_id
    const versionName = normalizeVersionName(body?.version_name, getNextVersionName(currentCount))
    let resolvedRequestMode = requestMode

    if (cohortId) {
      const { data: cohort } = await db
        .from('cohorts')
        .select('evaluation_mode_policy, locked_evaluation_mode')
        .eq('cohort_id', cohortId)
        .single()

      if (cohort?.evaluation_mode_policy === 'locked' && isRequestMode(cohort.locked_evaluation_mode)) {
        resolvedRequestMode = cohort.locked_evaluation_mode
      }
    }

    const { data: version, error: versionError } = await db
      .from('decks')
      .insert({
        team_id: sourceDeck.team_id || null,
        version: versionOrder === 1 ? 'before' : 'after',
        file_url: fileUrl,
        status: 'uploaded',
        submitted_by_user_id: sourceDeck.submitted_by_user_id,
        requested_evaluation_mode: resolvedRequestMode,
        request_notes: notes,
        requested_at: new Date().toISOString(),
        branch_name: versionName,
        branch_notes: notes,
        branch_order: versionOrder,
        branch_created_from_deck_id: sourceVersionId,
        content_type: contentType === 'video' ? 'pdf' : contentType,
        source_type: 'upload',
        cohort_id: cohortId,
      })
      .select('deck_id')
      .single()

    if (versionError || !version?.deck_id) {
      return NextResponse.json({ error: 'Failed to create version' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      version_id: version.deck_id,
      version_name: versionName,
    }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create version' }, { status: 500 })
  }
}
