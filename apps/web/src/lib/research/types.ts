export const RESEARCH_STATUSES = [
  'planned',
  'complete',
  'complete_with_caveats',
  'partial',
  'blocked',
  'invalidated',
] as const

export type ResearchStatus = typeof RESEARCH_STATUSES[number]

export const RESEARCH_ERA_ORDER = [
  'Dataset construction and foundational studies',
  'A5/A8 coding and calibration',
  'Model reliability and sensitivity',
  'Cohort scale evaluation and provenance',
  'Desktop blind-review study',
] as const

export type ResearchPublication = {
  publication_id: string
  source_commit_sha: string
  catalog_sha256: string
  inventory_sha256: string
  source_generated_at: string | null
  status: 'running' | 'complete' | 'failed'
  experiment_count: number
  artifact_count: number
  linked_artifact_count: number
  inferred_run_count: number
  uploaded_artifact_count: number
  summary: Record<string, unknown>
  error_message: string | null
  created_at: string
  completed_at: string | null
}

export type ResearchExperiment = {
  experiment_id: string
  occurred_on: string
  era: string
  study_slug: string
  activity_type: string
  name: string
  question: string
  design: string
  model_summary: string
  sample_summary: string
  planned_units: number
  completed_units: number
  status: ResearchStatus
  key_result: string
  limitations: string
  pipeline_repo_path: string
  evidence_repo_path: string
  tags: string[]
  catalog_record?: Record<string, unknown>
  publication_id: string | null
  source_commit_sha: string
  catalog_sha256: string
  updated_at: string
}

export type ResearchRun = {
  run_id: string
  experiment_id: string
  source_run_key: string
  label: string
  status: 'planned' | 'running' | 'complete' | 'partial' | 'failed' | 'invalidated'
  provider: string | null
  model: string | null
  started_at: string | null
  completed_at: string | null
  planned_units: number | null
  completed_units: number | null
  failed_units: number | null
  parameters: Record<string, unknown>
  metrics: Record<string, unknown>
  usage: Record<string, unknown>
  cost_usd: number | null
  runtime_ms: number | null
  error_summary: string | null
  source_plan_repo_path: string | null
  source_summary_repo_path: string | null
}

export type ResearchArtifact = {
  artifact_id: string
  repo_path: string
  collection_slug: string
  classification: string
  filename: string
  extension: string | null
  mime_type: string
  preview_kind: 'pdf' | 'html' | 'json' | 'table' | 'markdown' | 'text' | 'image' | 'download' | 'unavailable'
  size_bytes: number
  sha256: string
  storage_bucket: string | null
  storage_path: string | null
  is_sensitive: boolean
  metadata: Record<string, unknown>
}

export type ResearchArtifactLink = {
  role: 'pipeline' | 'evidence' | 'report' | 'dataset' | 'protocol' | 'other'
  run_id: string | null
  is_primary: boolean
  display_order: number
  artifact: ResearchArtifact
}

export type ResearchEraSummary = {
  era: string
  total: number
  byStatus: Record<ResearchStatus, number>
}

export type ResearchListResponse = {
  experiments: ResearchExperiment[]
  total: number
  filteredTotal: number
  offset: number
  limit: number
  summary: {
    byStatus: Record<ResearchStatus, number>
    byEra: ResearchEraSummary[]
    artifactCount: number
    runCount: number
    linkedArtifactCount: number
  }
  facets: {
    studies: string[]
    activityTypes: string[]
    eras: string[]
  }
  publication: ResearchPublication | null
}

export type ResearchDetailResponse = {
  experiment: ResearchExperiment
  runs: ResearchRun[]
  artifacts: ResearchArtifactLink[]
  publication: ResearchPublication | null
}

export function emptyResearchStatusCounts(): Record<ResearchStatus, number> {
  return {
    planned: 0,
    complete: 0,
    complete_with_caveats: 0,
    partial: 0,
    blocked: 0,
    invalidated: 0,
  }
}

