import { authFetch } from '@/lib/api-client'
import { RESEARCH_STATUSES, type ResearchDetailResponse, type ResearchListResponse, type ResearchPublication } from '../types'

import { ALL_FILTER, type ResearchFilters } from '../catalog-contracts'
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown) => typeof value === 'string'
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
const nullableString = (value: unknown) => value == null || string(value)
const strings = (value: unknown) => Array.isArray(value) && value.every(string)
const fields = (value: Record<string, unknown>, names: string[], valid: (value: unknown) => boolean) => names.every(name => valid(value[name]))
const counts = (value: unknown) => object(value) && RESEARCH_STATUSES.every(key => finite(value[key]))
const publication = (value: unknown): value is ResearchPublication | null => value === null || (object(value) && fields(value, ['publication_id', 'source_commit_sha', 'catalog_sha256', 'inventory_sha256'], string) && fields(value, ['completed_at', 'source_generated_at'], nullableString) && fields(value, ['artifact_count', 'uploaded_artifact_count'], finite))
const experiment = (value: unknown) => object(value) && fields(value, ['experiment_id', 'occurred_on', 'era', 'study_slug', 'activity_type', 'name', 'question', 'design', 'model_summary', 'sample_summary', 'key_result', 'limitations', 'pipeline_repo_path', 'evidence_repo_path', 'source_commit_sha', 'catalog_sha256'], string) && fields(value, ['planned_units', 'completed_units'], finite) && RESEARCH_STATUSES.includes(value.status as never)

export function validResearchList(value: unknown): value is ResearchListResponse {
  if (!object(value) || !Array.isArray(value.experiments) || !value.experiments.every(experiment) || !fields(value, ['total', 'filteredTotal', 'offset', 'limit'], finite) || !publication(value.publication)) return false
  const summary = value.summary, facets = value.facets
  return object(summary) && counts(summary.byStatus) && fields(summary, ['artifactCount', 'runCount', 'linkedArtifactCount'], finite) && Array.isArray(summary.byEra) && summary.byEra.every(row => object(row) && string(row.era) && counts(row.byStatus)) && object(facets) && fields(facets, ['studies', 'activityTypes', 'eras'], strings)
}
export function validResearchDetail(value: unknown): value is ResearchDetailResponse {
  if (!object(value) || !experiment(value.experiment) || !publication(value.publication) || !Array.isArray(value.runs) || !Array.isArray(value.artifacts)) return false
  return value.runs.every(run => object(run) && fields(run, ['run_id', 'label', 'status', 'source_run_key'], string) && fields(run, ['provider', 'model', 'completed_at', 'error_summary'], nullableString) && fields(run, ['planned_units', 'completed_units', 'failed_units', 'runtime_ms', 'cost_usd'], v => v === null || finite(v))) && value.artifacts.every(link => {
    if (!object(link) || !string(link.role) || !object(link.artifact)) return false
    const artifact = link.artifact
    return fields(artifact, ['artifact_id', 'filename', 'repo_path', 'classification', 'sha256', 'preview_kind'], string) && fields(artifact, ['extension', 'storage_path'], nullableString) && finite(artifact.size_bytes)
  })
}
export function researchListUrl(query: string, filters: ResearchFilters) {
  const params = new URLSearchParams({ limit: '200' })
  if (query.trim()) params.set('q', query.trim())
  if (filters.status !== ALL_FILTER) params.set('status', filters.status)
  if (filters.study !== ALL_FILTER) params.set('study', filters.study)
  if (filters.activityType !== ALL_FILTER) params.set('activity_type', filters.activityType)
  return `/api/admin/experiments?${params.toString()}`
}
export async function readResearch<T>(url: string, valid: (value: unknown) => value is T, retry: boolean): Promise<T> {
  const response = await authFetch(url, retry ? { cache: 'no-store' } : undefined)
  const payload: unknown = await response.json()
  if (!response.ok || !valid(payload)) throw new Error('Research data unavailable')
  return payload
}
