import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export async function GET() {
  try {
    const { data: decks, error } = await supabase
      .from('decks')
      .select(`
        deck_id,
        version,
        status,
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
  try {
    const body = await request.json()
    const { team_name, version, file_url } = body

    // Create or get team
    const { data: existingTeam } = await supabase
      .from('teams')
      .select('team_id')
      .eq('team_name', team_name)
      .single()

    let teamId: string

    if (existingTeam) {
      teamId = existingTeam.team_id
    } else {
      const { data: newTeam, error: teamError } = await supabase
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
    const { data: deck, error: deckError } = await supabase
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