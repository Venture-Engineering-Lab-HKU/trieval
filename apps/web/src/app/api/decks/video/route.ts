import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { normalizeVideoUrl, detectVideoProvider } from '@/lib/media/video-utils'

import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'

export const runtime = 'nodejs'

/**
 * POST /api/decks/video
 *
 * Creates a video deck + video_assets row from either:
 *   { source: 'url', video_url, submission_name, cohort_id? }
 *   { source: 'upload', storage_path, storage_bucket, audio_storage_path?, audio_storage_bucket?,
 *     original_filename, mime_type, size_bytes, submission_name, cohort_id? }
 *
 * Returns { deck_id, team_id }
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const db = auth.supabase

  try {
    const body = await workspaceRequestBody(request)
    const { source, submission_name, cohort_id } = body

    if (typeof submission_name !== 'string' || !submission_name.trim()) {
      return NextResponse.json({ error: 'submission_name is required' }, { status: 400 })
    }

    // ── Resolve source details ────────────────────────────────────────────────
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
      const { video_url } = body

      if (typeof video_url !== 'string' || !video_url.trim()) {
        return NextResponse.json({ error: 'video_url is required for source=url' }, { status: 400 })
      }

      let normalized: string
      try {
        normalized = normalizeVideoUrl(video_url.trim())
      } catch {
        return NextResponse.json({ error: 'Invalid video URL' }, { status: 400 })
      }

      normalizedSourceUrl = normalized
      videoProvider = detectVideoProvider(normalized)
      fileUrl = normalized
      deckSourceType = 'external_url'
    } else if (source === 'upload') {
      const { storage_path, storage_bucket, original_filename, mime_type, size_bytes } = body

      if (typeof storage_path !== 'string' || !storage_path || typeof storage_bucket !== 'string' || !storage_bucket) {
        return NextResponse.json({ error: 'storage_path and storage_bucket are required for source=upload' }, { status: 400 })
      }

      const { data: publicUrlData } = db.storage.from(storage_bucket).getPublicUrl(storage_path)
      fileUrl = publicUrlData.publicUrl
      normalizedSourceUrl = fileUrl
      videoProvider = 'direct'
      deckSourceType = 'upload'
      storagePath = typeof storage_path === 'string' ? storage_path : null
      storageBucket = typeof storage_bucket === 'string' ? storage_bucket : null
      audioStoragePath = typeof body.audio_storage_path === 'string' ? body.audio_storage_path : null
      audioStorageBucket = typeof body.audio_storage_bucket === 'string' ? body.audio_storage_bucket : null
      originalFilename = typeof original_filename === 'string' ? original_filename : null
      mimeType = typeof mime_type === 'string' ? mime_type : null
      sizeBytes = typeof size_bytes === 'number' ? size_bytes : null
    } else {
      return NextResponse.json({ error: 'source must be "url" or "upload"' }, { status: 400 })
    }

    const result = await workspaceCommand(db, 'create_workspace_material', { p_command: {
      kind: 'managed', title: submission_name.trim(),
      cohort_id: typeof cohort_id === 'string' ? cohort_id : null,
      file_url: fileUrl, content_type: 'video', source_type: deckSourceType,
      video_asset: {
        normalized_source_url: normalizedSourceUrl, provider: videoProvider,
        storage_path: storagePath, storage_bucket: storageBucket,
        audio_storage_path: audioStoragePath, audio_storage_bucket: audioStorageBucket,
        original_filename: originalFilename, mime_type: mimeType, size_bytes: sizeBytes,
      },
    } }, 'deck_id')
    return NextResponse.json({ deck_id: result.deck_id, team_id: result.team_id })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
