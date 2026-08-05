import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { formatPitchFileName } from '@/lib/workspace/branches'

type DeckRow = {
  deck_id: string
  file_url: string
  status: string
  created_at: string
  requested_evaluation_mode?: string | null
  branch_name?: string | null
  branch_order?: number | null
  teams:
    | {
        team_name?: string | null
        track?: string | null
      }
    | Array<{
        team_name?: string | null
        track?: string | null
      }>
    | null
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['super_admin', 'admin', 'user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  let query = auth.supabase
    .from('decks')
    .select(`
      deck_id,
      file_url,
      status,
      created_at,
      requested_evaluation_mode,
      branch_name,
      branch_order,
      teams (
        team_name,
        track
      )
    `)
    .eq('content_type', 'pdf')
    .order('created_at', { ascending: false })
    .limit(80)

  if (auth.role === 'entrepreneur') {
    query = query.eq('submitted_by_user_id', auth.user.id)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const decks = ((data || []) as DeckRow[]).map((deck) => {
    const team = asOne(deck.teams)
    return {
      deck_id: deck.deck_id,
      title: team?.team_name || 'Untitled submission',
      track: team?.track || null,
      pitch_file: formatPitchFileName(deck.branch_name, deck.branch_order),
      status: deck.status,
      request_type: deck.requested_evaluation_mode || 'ai',
      file_url: deck.file_url,
      created_at: deck.created_at,
    }
  })

  return NextResponse.json({ data: decks })
}
