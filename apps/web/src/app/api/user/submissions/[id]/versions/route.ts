import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { formatVersionName } from '@/lib/versions/version-format'
import { parseDeckContentType } from '@/lib/workspace/materials'
import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'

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

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  try {
    const { id } = await params
    const body = await workspaceRequestBody(request)
    const contentType = parseDeckContentType(body.content_type)
    const result = await workspaceCommand(auth.supabase, 'create_workspace_material', { p_command: {
      kind: 'personal', team_id: id, version_name: typeof body.version_name === 'string' ? body.version_name.trim() || null : null,
      notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
      file_url: typeof body.file_url === 'string' ? body.file_url.trim() : '',
      requested_evaluation_mode: isRequestMode(body.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai',
      content_type: contentType === 'video' ? 'pdf' : contentType, source_type: 'upload',
    } }, 'version_id')
    return NextResponse.json({ success: true, submission_id: result.submission_id, version_id: result.version_id, version_name: result.version_name }, { status: 201 })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
