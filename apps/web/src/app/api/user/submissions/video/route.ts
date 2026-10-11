import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { DEFAULT_BRANCH_NAME, normalizeBranchName } from '@/lib/workspace/branches'
import { normalizeVideoUrl, detectVideoProvider } from '@/lib/media/video-utils'
import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

/**
 * POST /api/user/submissions/video
 *
 * Creates a video submission (team + deck + video_assets) for the authenticated entrepreneur.
 *
 * Two source shapes:
 *   URL:  { source: 'url',  video_url, team_name, cohort_id?, requested_evaluation_mode?, branch_name?, request_notes? }
 *   File: { source: 'file', storage_path, storage_bucket, audio_storage_path?, audio_storage_bucket?,
 *           original_filename, mime_type, size_bytes, team_name, cohort_id?, requested_evaluation_mode?, branch_name?, request_notes? }
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const body = await workspaceRequestBody(request)
    const source: 'url' | 'file' = body?.source === 'file' ? 'file' : 'url'
    const title = typeof body?.team_name === 'string' ? body.team_name.trim() : ''
    const cohortId = typeof body?.cohort_id === 'string' && body.cohort_id.trim() ? body.cohort_id.trim() : null
    const requestMode = isRequestMode(body?.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai'
    const branchName = normalizeBranchName(body?.branch_name, DEFAULT_BRANCH_NAME)
    const notes = typeof body?.request_notes === 'string' && body.request_notes.trim() ? body.request_notes.trim() : null

    if (!title) return NextResponse.json({ error: 'Submission title is required' }, { status: 400 })

    // ── Resolve video source ──────────────────────────────────────────────────
    let fileUrl: string
    let deckSourceType: 'upload' | 'external_url'
    let normalizedSourceUrl: string
    let videoProvider: string
    let storagePath: string | null = null
    let storageBucket: string | null = null
    let audioStoragePath: string | null = null
    let audioStorageBucket: string | null = null
    let originalFilename: string | null = null
    let mimeType: string | null = null
    let sizeBytes: number | null = null

    if (source === 'url') {
      const rawUrl = typeof body?.video_url === 'string' ? body.video_url.trim() : ''
      if (!rawUrl) return NextResponse.json({ error: 'video_url is required' }, { status: 400 })

      let normalized: string
      try {
        normalized = normalizeVideoUrl(rawUrl)
      } catch {
        return NextResponse.json({ error: 'Invalid video URL. Paste a YouTube or Loom link.' }, { status: 400 })
      }

      fileUrl = normalized
      normalizedSourceUrl = normalized
      videoProvider = detectVideoProvider(normalized)
      deckSourceType = 'external_url'
    } else {
      const sp = body?.storage_path
      const sb = body?.storage_bucket
      if (typeof sp !== 'string' || !sp || typeof sb !== 'string' || !sb) return NextResponse.json({ error: 'storage_path and storage_bucket are required' }, { status: 400 })

      const { data: urlData } = db.storage.from(sb).getPublicUrl(sp)
      fileUrl = urlData.publicUrl
      normalizedSourceUrl = fileUrl
      videoProvider = 'direct'
      deckSourceType = 'upload'
      storagePath = sp
      storageBucket = sb
      audioStoragePath = typeof body?.audio_storage_path === 'string' ? body.audio_storage_path : null
      audioStorageBucket = typeof body?.audio_storage_bucket === 'string' ? body.audio_storage_bucket : null
      originalFilename = typeof body?.original_filename === 'string' ? body.original_filename : null
      mimeType = typeof body?.mime_type === 'string' ? body.mime_type : null
      sizeBytes = typeof body?.size_bytes === 'number' ? body.size_bytes : null
    }

    const result = await workspaceCommand(db, 'create_workspace_material', { p_command: {
      kind: 'personal', title: title,
      cohort_id: cohortId,
      version_name: branchName, notes, requested_evaluation_mode: requestMode,
      file_url: fileUrl, content_type: 'video', source_type: deckSourceType,
      video_asset: {
        normalized_source_url: normalizedSourceUrl, provider: videoProvider,
        storage_path: storagePath, storage_bucket: storageBucket,
        audio_storage_path: audioStoragePath, audio_storage_bucket: audioStorageBucket,
        original_filename: originalFilename, mime_type: mimeType, size_bytes: sizeBytes,
      },
    } }, 'deck_id')
    return NextResponse.json({ success: true, submission_id: result.submission_id, branch_id: result.branch_id, version_id: result.version_id }, { status: 201 })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
