import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { normalizeVideoUrl, detectVideoProvider } from '@/lib/media/video-utils'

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
    const body = await request.json()
    const { source, submission_name, cohort_id } = body

    if (!submission_name?.trim()) {
      return NextResponse.json({ error: 'submission_name is required' }, { status: 400 })
    }

    // ── Resolve or create team ────────────────────────────────────────────────
    const teamName = submission_name.trim()

    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', teamName)
      .maybeSingle()

    let teamId: string

    if (existingTeam?.team_id) {
      teamId = existingTeam.team_id
    } else {
      const { data: newTeam, error: teamError } = await db
        .from('teams')
        .insert({ team_name: teamName })
        .select('team_id')
        .single()

      if (teamError || !newTeam?.team_id) {
        return NextResponse.json({ error: 'Could not create team' }, { status: 500 })
      }
      teamId = newTeam.team_id
    }

    // ── Resolve source details ────────────────────────────────────────────────
    let fileUrl: string
    let deckSourceType: 'upload' | 'external_url'
    let videoAssetSourceType: 'upload' | 'external_url'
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

      if (!video_url?.trim()) {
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
      videoAssetSourceType = 'external_url'
    } else if (source === 'upload') {
      const { storage_path, storage_bucket, original_filename, mime_type, size_bytes } = body

      if (!storage_path || !storage_bucket) {
        return NextResponse.json({ error: 'storage_path and storage_bucket are required for source=upload' }, { status: 400 })
      }

      const { data: publicUrlData } = db.storage.from(storage_bucket).getPublicUrl(storage_path)
      fileUrl = publicUrlData.publicUrl
      normalizedSourceUrl = fileUrl
      videoProvider = 'direct'
      deckSourceType = 'upload'
      videoAssetSourceType = 'upload'
      storagePath = storage_path
      storageBucket = storage_bucket
      audioStoragePath = body.audio_storage_path ?? null
      audioStorageBucket = body.audio_storage_bucket ?? null
      originalFilename = original_filename ?? null
      mimeType = mime_type ?? null
      sizeBytes = typeof size_bytes === 'number' ? size_bytes : null
    } else {
      return NextResponse.json({ error: 'source must be "url" or "upload"' }, { status: 400 })
    }

    // ── Determine next version ────────────────────────────────────────────────
    const { count } = await db
      .from('decks')
      .select('deck_id', { count: 'exact', head: true })
      .eq('team_id', teamId)

    const branchOrder = (count || 0) + 1

    // ── Create deck ───────────────────────────────────────────────────────────
    const { data: deck, error: deckError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version: branchOrder === 1 ? 'before' : 'after',
        branch_name: branchOrder === 1 ? 'Main branch' : `Branch ${branchOrder}`,
        branch_order: branchOrder,
        file_url: fileUrl,
        status: 'uploaded',
        content_type: 'video',
        source_type: deckSourceType,
        cohort_id: cohort_id ?? null,
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      return NextResponse.json({ error: deckError?.message || 'Could not create deck' }, { status: 500 })
    }

    // ── Create video_assets ───────────────────────────────────────────────────
    const { error: assetError } = await db.from('video_assets').insert({
      deck_id: deck.deck_id,
      source_type: videoAssetSourceType,
      source_url: fileUrl,
      normalized_source_url: normalizedSourceUrl,
      storage_bucket: storageBucket,
      storage_path: storagePath,
      audio_storage_path: audioStoragePath,
      audio_storage_bucket: audioStorageBucket,
      original_filename: originalFilename,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      provider: videoProvider,
    })

    if (assetError) {
      // Roll back deck
      await db.from('decks').delete().eq('deck_id', deck.deck_id)
      return NextResponse.json({ error: assetError.message }, { status: 500 })
    }

    return NextResponse.json({ deck_id: deck.deck_id, team_id: teamId })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
