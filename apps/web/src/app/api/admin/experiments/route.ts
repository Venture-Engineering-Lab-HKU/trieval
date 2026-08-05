import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import {
  RESEARCH_ERA_ORDER,
  RESEARCH_STATUSES,
  emptyResearchStatusCounts,
  type ResearchExperiment,
  type ResearchListResponse,
  type ResearchPublication,
  type ResearchStatus,
} from '@/lib/research/types'

const EXPERIMENT_COLUMNS = `
  experiment_id,
  occurred_on,
  era,
  study_slug,
  activity_type,
  name,
  question,
  design,
  model_summary,
  sample_summary,
  planned_units,
  completed_units,
  status,
  key_result,
  limitations,
  pipeline_repo_path,
  evidence_repo_path,
  tags,
  publication_id,
  source_commit_sha,
  catalog_sha256,
  updated_at
` as const

function safeLimit(value: string | null) {
  const parsed = Number(value)
  return Number.isInteger(parsed) ? Math.min(200, Math.max(1, parsed)) : 100
}

function safeOffset(value: string | null) {
  const parsed = Number(value)
  return Number.isInteger(parsed) ? Math.max(0, parsed) : 0
}

function includesText(experiment: ResearchExperiment, query: string) {
  const haystack = [
    experiment.experiment_id,
    experiment.name,
    experiment.question,
    experiment.key_result,
    experiment.model_summary,
    experiment.sample_summary,
  ].join(' ').toLowerCase()
  return haystack.includes(query)
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const [{ data: experimentRows, error: experimentError }, publicationResult, artifactResult, runResult, linkResult] = await Promise.all([
    auth.supabase
      .from('research_experiments')
      .select(EXPERIMENT_COLUMNS)
      .eq('is_current', true)
      .order('occurred_on', { ascending: false })
      .order('experiment_id', { ascending: false }),
    auth.supabase
      .from('research_publications')
      .select('*')
      .eq('status', 'complete')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    auth.supabase
      .from('research_artifacts')
      .select('*', { count: 'exact', head: true })
      .eq('is_current', true),
    auth.supabase
      .from('research_experiment_runs')
      .select('*', { count: 'exact', head: true })
      .eq('is_current', true),
    auth.supabase
      .from('research_experiment_artifacts')
      .select('*', { count: 'exact', head: true })
      .eq('is_current', true),
  ])

  if (experimentError) {
    console.error('[GET /api/admin/experiments]', experimentError)
    return NextResponse.json(
      {
        error: 'Research catalog unavailable. Apply migration 48 and publish the repository catalog.',
        detail: experimentError.message,
      },
      { status: 503 },
    )
  }

  const supportingQueryError = publicationResult.error || artifactResult.error || runResult.error || linkResult.error
  if (supportingQueryError) {
    console.error('[GET /api/admin/experiments] supporting metrics', supportingQueryError)
    return NextResponse.json(
      { error: 'Research catalog metrics could not be reconciled.', detail: supportingQueryError.message },
      { status: 503 },
    )
  }

  const experiments = (experimentRows ?? []) as ResearchExperiment[]
  const byStatus = emptyResearchStatusCounts()
  for (const experiment of experiments) byStatus[experiment.status] += 1

  const eras = [
    ...RESEARCH_ERA_ORDER.filter((era) => experiments.some((experiment) => experiment.era === era)),
    ...[...new Set(experiments.map((experiment) => experiment.era))]
      .filter((era) => !RESEARCH_ERA_ORDER.includes(era as typeof RESEARCH_ERA_ORDER[number]))
      .sort(),
  ]
  const byEra = eras.map((era) => {
    const members = experiments.filter((experiment) => experiment.era === era)
    const eraStatusCounts = emptyResearchStatusCounts()
    for (const member of members) eraStatusCounts[member.status] += 1
    return { era, total: members.length, byStatus: eraStatusCounts }
  })

  const searchParams = new URL(request.url).searchParams
  const query = (searchParams.get('q') || '').trim().toLowerCase()
  const status = searchParams.get('status') as ResearchStatus | null
  const study = searchParams.get('study')
  const activityType = searchParams.get('activity_type')
  const era = searchParams.get('era')
  const limit = safeLimit(searchParams.get('limit'))
  const offset = safeOffset(searchParams.get('offset'))

  const filtered = experiments.filter((experiment) => {
    if (query && !includesText(experiment, query)) return false
    if (status && RESEARCH_STATUSES.includes(status) && experiment.status !== status) return false
    if (study && experiment.study_slug !== study) return false
    if (activityType && experiment.activity_type !== activityType) return false
    if (era && experiment.era !== era) return false
    return true
  })

  const response: ResearchListResponse = {
    experiments: filtered.slice(offset, offset + limit),
    total: experiments.length,
    filteredTotal: filtered.length,
    offset,
    limit,
    summary: {
      byStatus,
      byEra,
      artifactCount: artifactResult.count ?? 0,
      runCount: runResult.count ?? 0,
      linkedArtifactCount: linkResult.count ?? 0,
    },
    facets: {
      studies: [...new Set(experiments.map((experiment) => experiment.study_slug))].sort(),
      activityTypes: [...new Set(experiments.map((experiment) => experiment.activity_type))].sort(),
      eras,
    },
    publication: (publicationResult.data as ResearchPublication | null) ?? null,
  }

  return NextResponse.json(response, {
    headers: { 'Cache-Control': 'private, max-age=30' },
  })
}
