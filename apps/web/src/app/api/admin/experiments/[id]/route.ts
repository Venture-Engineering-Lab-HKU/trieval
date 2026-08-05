import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import type {
  ResearchArtifact,
  ResearchArtifactLink,
  ResearchDetailResponse,
  ResearchExperiment,
  ResearchPublication,
  ResearchRun,
} from '@/lib/research/types'

type ArtifactJoinRow = {
  role: ResearchArtifactLink['role']
  run_id: string | null
  is_primary: boolean
  display_order: number
  artifact: ResearchArtifact | ResearchArtifact[] | null
}

function firstArtifact(value: ArtifactJoinRow['artifact']) {
  if (!value) return null
  return Array.isArray(value) ? value[0] ?? null : value
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params
  const experimentId = decodeURIComponent(id)

  const { data: experiment, error: experimentError } = await auth.supabase
    .from('research_experiments')
    .select('*')
    .eq('experiment_id', experimentId)
    .eq('is_current', true)
    .maybeSingle()

  if (experimentError) {
    console.error('[GET /api/admin/experiments/[id]]', experimentError)
    return NextResponse.json({ error: experimentError.message }, { status: 500 })
  }
  if (!experiment) return NextResponse.json({ error: 'Experiment not found' }, { status: 404 })

  const [runsResult, artifactsResult, publicationResult] = await Promise.all([
    auth.supabase
      .from('research_experiment_runs')
      .select('*')
      .eq('experiment_id', experimentId)
      .eq('is_current', true)
      .order('completed_at', { ascending: false, nullsFirst: false })
      .order('label'),
    auth.supabase
      .from('research_experiment_artifacts')
      .select(`
        role,
        run_id,
        is_primary,
        display_order,
        artifact:research_artifacts!inner (*)
      `)
      .eq('experiment_id', experimentId)
      .eq('is_current', true)
      .eq('research_artifacts.is_current', true)
      .order('display_order')
      .order('role'),
    experiment.publication_id
      ? auth.supabase
          .from('research_publications')
          .select('*')
          .eq('publication_id', experiment.publication_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  const queryError = runsResult.error || artifactsResult.error || publicationResult.error
  if (queryError) {
    console.error('[GET /api/admin/experiments/[id]] related data', queryError)
    return NextResponse.json({ error: queryError.message }, { status: 500 })
  }

  const artifactLinks = ((artifactsResult.data ?? []) as ArtifactJoinRow[])
    .map((link) => {
      const artifact = firstArtifact(link.artifact)
      return artifact ? { ...link, artifact } : null
    })
    .filter((link): link is ResearchArtifactLink => Boolean(link))

  const response: ResearchDetailResponse = {
    experiment: experiment as ResearchExperiment,
    runs: (runsResult.data ?? []) as ResearchRun[],
    artifacts: artifactLinks,
    publication: (publicationResult.data as ResearchPublication | null) ?? null,
  }

  return NextResponse.json(response, {
    headers: { 'Cache-Control': 'private, max-age=30' },
  })
}

