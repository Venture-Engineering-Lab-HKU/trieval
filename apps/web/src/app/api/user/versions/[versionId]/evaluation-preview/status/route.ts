import { NextRequest, NextResponse } from 'next/server'
import { canAccessDeck } from '@/lib/workspace/cohort-utils'
import { requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const { versionId } = await params
  const representation = request.nextUrl.searchParams.get('representation') || 'hybrid_text_plus_images'

  const { data: deck, error: deckError } = await auth.supabase
    .from('decks')
    .select('deck_id, cohort_id, submitted_by_user_id')
    .eq('deck_id', versionId)
    .single()
  if (deckError || !deck) return NextResponse.json({ error: 'Version not found' }, { status: 404 })

  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .single()
  if (!profile?.is_active) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const allowed = await canAccessDeck({
    authRole: normalizeAppRole(profile.role),
    authUserId: auth.user.id,
    submittedByUserId: deck.submitted_by_user_id,
    cohortId: deck.cohort_id,
    db: auth.supabase,
  })
  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const db = auth.supabase
  const { data: artifact, error: artifactError } = await db
    .from('deck_representation_artifacts')
    .select('artifact_id, status, error_message')
    .eq('deck_id', versionId)
    .eq('representation_id', representation)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (artifactError) return NextResponse.json({ error: artifactError.message }, { status: 500 })
  if (artifact) return NextResponse.json({ status: 'completed', artifact_id: artifact.artifact_id })

  const { data: preparationJob } = await db
    .from('deck_representation_jobs')
    .select('preparation_job_id, status, error_message')
    .eq('deck_id', versionId)
    .eq('representation_id', representation)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  return NextResponse.json({
    status: preparationJob?.status || 'queued',
    preparation_job_id: preparationJob?.preparation_job_id || null,
    error: preparationJob?.error_message || null,
  })
}
