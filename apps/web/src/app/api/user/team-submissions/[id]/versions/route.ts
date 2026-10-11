import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { parseDeckContentType } from '@/lib/workspace/materials'
import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  try {
    const { id } = await params
    const body = await workspaceRequestBody(request)
    const contentType = parseDeckContentType(body.content_type)
    const result = await workspaceCommand(auth.supabase, 'create_workspace_material', { p_command: {
      kind: 'managed-version', source_deck_id: id, version_name: typeof body.version_name === 'string' ? body.version_name.trim() || null : null,
      notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
      file_url: typeof body.file_url === 'string' ? body.file_url.trim() : '',
      requested_evaluation_mode: isRequestMode(body.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai',
      content_type: contentType === 'video' ? 'pdf' : contentType, source_type: 'upload',
    } }, 'version_id')
    return NextResponse.json({ success: true, version_id: result.version_id, version_name: result.version_name }, { status: 201 })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
