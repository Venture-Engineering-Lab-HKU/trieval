import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RequestMode = 'ai' | 'human' | 'hybrid'
type DeckVersion = 'before' | 'after'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

function isDeckVersion(value: unknown): value is DeckVersion {
  return value === 'before' || value === 'after'
}

/**
 * GET /api/user/decks
 * List decks submitted by current entrepreneur.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data, error } = await db
      .from('decks')
      .select(`
        deck_id,
        version,
        status,
        file_url,
        content_type,
        source_type,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        teams (
          team_name
        )
      `)
      .eq('submitted_by_user_id', auth.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ data: data || [] })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch decks' }, { status: 500 })
  }
}

/**
 * POST /api/user/decks
 * Create a deck request for current entrepreneur.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const {
      team_name,
      version,
      file_url,
      requested_evaluation_mode,
      request_notes,
      content_type,
    }: {
      team_name?: string
      version?: DeckVersion
      file_url?: string
      requested_evaluation_mode?: RequestMode
      request_notes?: string
      content_type?: string
    } = body

    if (!team_name?.trim()) {
      return NextResponse.json({ error: 'team_name is required' }, { status: 400 })
    }

    if (!file_url?.trim()) {
      return NextResponse.json({ error: 'file_url is required' }, { status: 400 })
    }

    if (!isDeckVersion(version)) {
      return NextResponse.json({ error: 'version must be before or after' }, { status: 400 })
    }

    const requestMode = requested_evaluation_mode || 'ai'
    if (!isRequestMode(requestMode)) {
      return NextResponse.json({ error: 'requested_evaluation_mode must be ai, human, or hybrid' }, { status: 400 })
    }

    // Find or create team owned by this entrepreneur.
    const normalizedTeamName = team_name.trim()
    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', normalizedTeamName)
      .eq('owner_user_id', auth.user.id)
      .maybeSingle()

    let teamId = existingTeam?.team_id

    if (!teamId) {
      const { data: insertedTeam, error: teamInsertError } = await db
        .from('teams')
        .insert({
          team_name: normalizedTeamName,
          owner_user_id: auth.user.id,
        })
        .select('team_id')
        .single()

      if (teamInsertError || !insertedTeam?.team_id) {
        return NextResponse.json({ error: 'Failed to create team' }, { status: 500 })
      }

      teamId = insertedTeam.team_id
    }

    const { data: deck, error: deckError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version,
        file_url: file_url.trim(),
        status: 'uploaded',
        submitted_by_user_id: auth.user.id,
        requested_evaluation_mode: requestMode,
        request_notes: request_notes?.trim() || null,
        requested_at: new Date().toISOString(),
        content_type: parseDeckContentType(content_type),
        source_type: 'upload',
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      return NextResponse.json({ error: 'Failed to create deck request' }, { status: 500 })
    }

    return NextResponse.json({ success: true, deck_id: deck.deck_id }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create deck request' }, { status: 500 })
  }
}
