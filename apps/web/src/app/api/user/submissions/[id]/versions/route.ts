import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { formatVersionName, getNextVersionName, normalizeVersionName } from '@/lib/versions/version-format'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { id } = await params
    const { data: team, error: teamError } = await db
      .from('teams')
      .select('team_id')
      .eq('team_id', id)
      .eq('owner_user_id', auth.user.id)
      .single()

    if (teamError || !team) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    const { data: versions, error } = await db
      .from('decks')
      .select('deck_id, branch_name, branch_notes, branch_order, status, file_url, content_type, source_type, created_at, requested_evaluation_mode')
      .eq('team_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .order('branch_order', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({
      data: (versions || []).map((version) => ({
        version_id: version.deck_id,
        version_name: formatVersionName(version.branch_name, version.branch_order),
        notes: version.branch_notes,
        order: version.branch_order,
        status: version.status,
        file_url: version.file_url,
        content_type: version.content_type,
        source_type: version.source_type,
        requested_evaluation_mode: version.requested_evaluation_mode,
        created_at: version.created_at,
      })),
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load versions' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { id } = await params
    const body = await request.json()
    const fileUrl = typeof body?.file_url === 'string' ? body.file_url.trim() : ''
    const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null
    const requestMode = isRequestMode(body?.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai'
    const contentType = parseDeckContentType(body?.content_type)

    if (!fileUrl) {
      return NextResponse.json({ error: 'File URL is required' }, { status: 400 })
    }

    const { data: team, error: teamError } = await db
      .from('teams')
      .select('team_id')
      .eq('team_id', id)
      .eq('owner_user_id', auth.user.id)
      .single()

    if (teamError || !team) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    const { data: existingVersions, error: versionsError } = await db
      .from('decks')
      .select('deck_id, branch_order, cohort_id')
      .eq('team_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .order('branch_order', { ascending: false })

    if (versionsError) {
      return NextResponse.json({ error: versionsError.message }, { status: 500 })
    }

    const currentCount = existingVersions?.length || 0
    const maxVersionOrder = Math.max(0, ...(existingVersions || []).map((version) => version.branch_order || 0))
    const versionOrder = maxVersionOrder + 1
    const sourceVersion = existingVersions?.[0]?.deck_id || null
    const cohortId = existingVersions?.[0]?.cohort_id || null
    const versionName = normalizeVersionName(body?.version_name, getNextVersionName(currentCount))
    let resolvedRequestMode = requestMode

    if (cohortId) {
      const { data: cohort } = await db
        .from('cohorts')
        .select('evaluation_mode_policy, locked_evaluation_mode')
        .eq('cohort_id', cohortId)
        .single()

      if (
        cohort?.evaluation_mode_policy === 'locked' &&
        isRequestMode(cohort.locked_evaluation_mode)
      ) {
        resolvedRequestMode = cohort.locked_evaluation_mode
      }
    }

    const { data: version, error: versionError } = await db
      .from('decks')
      .insert({
        team_id: id,
        version: versionOrder === 1 ? 'before' : 'after',
        file_url: fileUrl,
        status: 'uploaded',
        submitted_by_user_id: auth.user.id,
        requested_evaluation_mode: resolvedRequestMode,
        request_notes: notes,
        requested_at: new Date().toISOString(),
        branch_name: versionName,
        branch_notes: notes,
        branch_order: versionOrder,
        branch_created_from_deck_id: sourceVersion,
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
      submission_id: id,
      version_id: version.deck_id,
      version_name: versionName,
    }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create version' }, { status: 500 })
  }
}
