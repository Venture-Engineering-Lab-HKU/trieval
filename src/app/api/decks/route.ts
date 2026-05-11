import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { data: decks, error } = await db
      .from('decks')
      .select(`
        deck_id,
        version,
        status,
        file_url,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        teams (
          team_name
        )
      `)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json(decks)
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const { team_name, version, file_url } = body

    // Create or get team
    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', team_name)
      .single()

    let teamId: string

    if (existingTeam) {
      teamId = existingTeam.team_id
    } else {
      const { data: newTeam, error: teamError } = await db
        .from('teams')
        .insert({ team_name })
        .select('team_id')
        .single()

      if (teamError || !newTeam) {
        return NextResponse.json({ error: 'Failed to create team' }, { status: 500 })
      }
      teamId = newTeam.team_id
    }

    // Create deck record
    const { data: deck, error: deckError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version,
        file_url,
        status: 'uploaded'
      })
      .select()
      .single()

    if (deckError) {
      return NextResponse.json({ error: deckError.message }, { status: 500 })
    }

    return NextResponse.json(deck)
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
