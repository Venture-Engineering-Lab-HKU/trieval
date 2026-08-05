import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import type { ResearchArtifact } from '@/lib/research/types'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; artifactId: string }> },
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id, artifactId } = await params
  const experimentId = decodeURIComponent(id)
  const resolvedArtifactId = decodeURIComponent(artifactId)

  const { data: link, error: linkError } = await auth.supabase
    .from('research_experiment_artifacts')
    .select('artifact_id')
    .eq('experiment_id', experimentId)
    .eq('artifact_id', resolvedArtifactId)
    .eq('is_current', true)
    .maybeSingle()

  if (linkError) return NextResponse.json({ error: linkError.message }, { status: 500 })
  if (!link) return NextResponse.json({ error: 'Artifact not found for this experiment' }, { status: 404 })

  const { data: artifact, error: artifactError } = await auth.supabase
    .from('research_artifacts')
    .select('*')
    .eq('artifact_id', resolvedArtifactId)
    .eq('is_current', true)
    .maybeSingle()

  if (artifactError) return NextResponse.json({ error: artifactError.message }, { status: 500 })
  if (!artifact) return NextResponse.json({ error: 'Artifact not found' }, { status: 404 })

  const typedArtifact = artifact as ResearchArtifact
  if (!typedArtifact.storage_bucket || !typedArtifact.storage_path) {
    return NextResponse.json(
      { error: 'This artifact is indexed for provenance but has not been uploaded for web access.' },
      { status: 409 },
    )
  }

  const download = new URL(request.url).searchParams.get('download') === '1'
  const { data: signed, error: signedError } = await auth.supabase.storage
    .from(typedArtifact.storage_bucket)
    .createSignedUrl(
      typedArtifact.storage_path,
      600,
      download ? { download: typedArtifact.filename } : undefined,
    )

  if (signedError || !signed?.signedUrl) {
    return NextResponse.json({ error: signedError?.message || 'Could not sign artifact URL' }, { status: 500 })
  }

  return NextResponse.json({
    url: signed.signedUrl,
    expiresIn: 600,
    filename: typedArtifact.filename,
    mimeType: typedArtifact.mime_type,
    previewKind: typedArtifact.preview_kind,
  })
}

