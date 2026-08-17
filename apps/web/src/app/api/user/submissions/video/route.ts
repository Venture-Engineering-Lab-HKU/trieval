import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { DEFAULT_BRANCH_NAME, normalizeBranchName } from '@/lib/workspace/branches'
import { normalizeVideoUrl, detectVideoProvider } from '@/lib/media/video-utils'
import { getNextVersionName } from '@/lib/versions/version-format'

type RequestMode = 'ai' | 'human' | 'hybrid'

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

function resolveLegacyVersion(count: number): 'before' | 'after' {
  return count === 0 ? 'before' : 'after'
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
    const body = await request.json()
    const source: 'url' | 'file' = body?.source === 'file' ? 'file' : 'url'
    const title = typeof body?.team_name === 'string' ? body.team_name.trim() : ''
    const cohortId = typeof body?.cohort_id === 'string' && body.cohort_id.trim() ? body.cohort_id.trim() : null
    const requestMode = isRequestMode(body?.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai'
    const branchName = normalizeBranchName(body?.branch_name, DEFAULT_BRANCH_NAME)
    const notes = typeof body?.request_notes === 'string' && body.request_notes.trim() ? body.request_notes.trim() : null
    const submissionGroupId = typeof body?.submission_group_id === 'string' && body.submission_group_id.trim()
      ? body.submission_group_id.trim()
      : null

    if (!title) return NextResponse.json({ error: 'Submission title is required' }, { status: 400 })

    if (submissionGroupId) {
      const { data: group } = await db
        .from('submission_groups')
        .select('submission_group_id')
        .eq('submission_group_id', submissionGroupId)
        .eq('owner_user_id', auth.user.id)
        .maybeSingle()
      if (!group) return NextResponse.json({ error: 'Submission group not found' }, { status: 404 })
    }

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
      if (!sp || !sb) return NextResponse.json({ error: 'storage_path and storage_bucket are required' }, { status: 400 })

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

    // ── Validate cohort membership + resolve mode ─────────────────────────────
    let resolvedRequestMode = requestMode
    if (cohortId) {
      const { data: membership } = await db
        .from('cohort_members')
        .select('cohort_member_id')
        .eq('cohort_id', cohortId)
        .eq('user_id', auth.user.id)
        .eq('role', 'entrepreneur')
        .maybeSingle()

      const { data: adminMembership } = await db
        .from('cohort_admins')
        .select('cohort_admin_id')
        .eq('cohort_id', cohortId)
        .eq('user_id', auth.user.id)
        .maybeSingle()

      if (!membership && !adminMembership) {
        return NextResponse.json({ error: 'You are not a member of this team' }, { status: 403 })
      }

      const { data: cohort } = await db
        .from('cohorts')
        .select('evaluation_mode_policy, locked_evaluation_mode, submission_opens_at, submission_closes_at')
        .eq('cohort_id', cohortId)
        .single()

      if (cohort?.submission_opens_at && new Date(cohort.submission_opens_at).getTime() > Date.now()) {
        return NextResponse.json({ error: 'This team submission window is not open yet' }, { status: 400 })
      }
      if (cohort?.submission_closes_at && new Date(cohort.submission_closes_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'This team submission window has closed' }, { status: 400 })
      }
      if (cohort?.evaluation_mode_policy === 'locked' && isRequestMode(cohort.locked_evaluation_mode)) {
        resolvedRequestMode = cohort.locked_evaluation_mode
      }
    }

    // ── Resolve or create team ────────────────────────────────────────────────
    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', title)
      .eq('owner_user_id', auth.user.id)
      .maybeSingle()

    let teamId = existingTeam?.team_id
    if (!teamId) {
      const { data: team, error: teamError } = await db
        .from('teams')
        .insert({ team_name: title, owner_user_id: auth.user.id })
        .select('team_id')
        .single()

      if (teamError || !team?.team_id) {
        return NextResponse.json({ error: 'Failed to create submission' }, { status: 500 })
      }
      teamId = team.team_id
    }

    // ── Determine branch order ────────────────────────────────────────────────
    const { count } = await db
      .from('decks')
      .select('deck_id', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .eq('submitted_by_user_id', auth.user.id)

    const branchCount = count || 0
    const versionName = branchCount > 0 && branchName === DEFAULT_BRANCH_NAME
      ? getNextVersionName(branchCount)
      : branchName

    // ── Create deck ───────────────────────────────────────────────────────────
    const { data: deck, error: deckError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version: resolveLegacyVersion(branchCount),
        file_url: fileUrl,
        status: 'uploaded',
        submitted_by_user_id: auth.user.id,
        requested_evaluation_mode: resolvedRequestMode,
        request_notes: notes,
        requested_at: new Date().toISOString(),
        branch_name: versionName,
        branch_notes: notes,
        branch_order: branchCount + 1,
        content_type: 'video',
        source_type: deckSourceType,
        cohort_id: cohortId,
        submission_group_id: submissionGroupId,
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      return NextResponse.json({ error: 'Failed to create submission' }, { status: 500 })
    }

    // ── Create video_assets ───────────────────────────────────────────────────
    const { error: assetError } = await db.from('video_assets').insert({
      deck_id: deck.deck_id,
      source_type: deckSourceType,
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
      await db.from('decks').delete().eq('deck_id', deck.deck_id)
      return NextResponse.json({ error: assetError.message }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      submission_id: teamId,
      branch_id: deck.deck_id,
      version_id: deck.deck_id,
    }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create video submission' }, { status: 500 })
  }
}
