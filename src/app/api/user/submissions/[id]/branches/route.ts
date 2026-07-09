import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { normalizeBranchName } from '@/lib/workspace/branches'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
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
    const branchName = normalizeBranchName(body?.branch_name, 'Revised pitch')
    const requestMode = isRequestMode(body?.requested_evaluation_mode)
      ? body.requested_evaluation_mode
      : 'ai'
    const contentType = parseDeckContentType(body?.content_type)
    const notes = typeof body?.branch_notes === 'string' && body.branch_notes.trim()
      ? body.branch_notes.trim()
      : null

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

    const { count } = await db
      .from('decks')
      .select('deck_id', { count: 'exact', head: true })
      .eq('team_id', id)
      .eq('submitted_by_user_id', auth.user.id)

    const { data: sourceBranch } = await db
      .from('decks')
      .select('deck_id')
      .eq('team_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .order('branch_order', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const branchOrder = (count || 0) + 1
    const { data: branch, error: branchError } = await db
      .from('decks')
      .insert({
        team_id: id,
        version: 'after',
        file_url: fileUrl,
        status: 'uploaded',
        submitted_by_user_id: auth.user.id,
        requested_evaluation_mode: requestMode,
        request_notes: notes,
        requested_at: new Date().toISOString(),
        branch_name: branchName,
        branch_notes: notes,
        branch_order: branchOrder,
        branch_created_from_deck_id: sourceBranch?.deck_id || null,
        content_type: contentType === 'video' ? 'pdf' : contentType,
        source_type: 'upload',
      })
      .select('deck_id')
      .single()

    if (branchError || !branch?.deck_id) {
      return NextResponse.json({ error: 'Failed to create pitch file' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      submission_id: id,
      branch_id: branch.deck_id,
    }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create pitch file' }, { status: 500 })
  }
}
