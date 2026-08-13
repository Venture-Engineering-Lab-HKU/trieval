import { NextRequest, NextResponse } from 'next/server'
import { isControlledDocumentRepresentation, type DocumentRepresentation } from '@trieval/evaluation-contracts'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { normalizeAppRole } from '@/lib/auth'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { prepareControlledRepresentation } from '@/lib/media/controlled-representations'

export const runtime = 'nodejs'

function serializableArtifact(artifact: Awaited<ReturnType<typeof prepareControlledRepresentation>>) {
  return {
    artifact_id: artifact.artifact_id,
    deck_id: artifact.deck_id,
    representation_id: artifact.representation_id,
    representation_version: artifact.representation_version,
    source_sha256: artifact.source_sha256,
    artifact_sha256: artifact.artifact_sha256,
    storage_prefix: artifact.storage_prefix,
    manifest: artifact.manifest,
    text: artifact.text,
    text_available: artifact.text_available,
    was_truncated: artifact.was_truncated,
    pages: artifact.pages,
  }
}

async function authorizeDeck(request: NextRequest, deckId: string) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth
  const { data: deck, error } = await auth.supabase
    .from('decks')
    .select('deck_id, team_id, cohort_id, submitted_by_user_id')
    .eq('deck_id', deckId)
    .single()
  if (error || !deck) return { response: NextResponse.json({ error: 'Version not found' }, { status: 404 }) }
  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .single()
  if (!profile?.is_active) return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  const allowed = await canAccessDeck({
    authRole: normalizeAppRole(profile.role),
    authUserId: auth.user.id,
    submittedByUserId: deck.submitted_by_user_id,
    cohortId: deck.cohort_id,
    db: auth.supabase,
  })
  if (!allowed) return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { ...auth, deck }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const auth = await authorizeDeck(request, id)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => ({})) as { representation?: unknown }
  const representation = body.representation
  if (!isControlledDocumentRepresentation(representation)) {
    return NextResponse.json({ error: 'A controlled document representation is required.' }, { status: 400 })
  }
  try {
    const artifact = await prepareControlledRepresentation({
      db: createServiceRoleClient() || auth.supabase,
      deckId: id,
      requestedByUserId: auth.user.id,
      representation: representation as DocumentRepresentation,
    })
    return NextResponse.json({ artifact: serializableArtifact(artifact) })
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Could not prepare representation',
    }, { status: 422 })
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const auth = await authorizeDeck(request, id)
  if ('response' in auth) return auth.response
  const searchParams = new URL(request.url).searchParams
  const representation = searchParams.get('representation')
  const artifactId = searchParams.get('artifact_id')
  const db = createServiceRoleClient() || auth.supabase
  if (artifactId) {
    const { data: artifact, error: artifactError } = await db
      .from('deck_representation_artifacts')
      .select('*')
      .eq('deck_id', id)
      .eq('artifact_id', artifactId)
      .single()
    if (artifactError || !artifact) return NextResponse.json({ error: 'Representation artifact not found' }, { status: 404 })
    const { data: pages, error: pageError } = await db
      .from('deck_representation_pages')
      .select('*')
      .eq('artifact_id', artifactId)
      .order('page_number', { ascending: true })
    if (pageError) return NextResponse.json({ error: pageError.message }, { status: 500 })
    const signedPages = await Promise.all((pages || []).map(async (page) => {
      if (!page.image_storage_path) return { ...page, image_url: null }
      const { data: signed } = await db.storage.from('evaluation-inputs').createSignedUrl(page.image_storage_path, 600)
      return { ...page, image_url: signed?.signedUrl || null }
    }))
    return NextResponse.json({ artifact, pages: signedPages })
  }
  let query = db
    .from('deck_representation_artifacts')
    .select('artifact_id, deck_id, representation_id, representation_version, source_sha256, artifact_sha256, status, storage_prefix, manifest_json, page_count, character_count, truncation_status, error_message, created_at')
    .eq('deck_id', id)
    .order('created_at', { ascending: false })
  if (representation && isControlledDocumentRepresentation(representation)) query = query.eq('representation_id', representation)
  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ artifacts: data || [] })
}
