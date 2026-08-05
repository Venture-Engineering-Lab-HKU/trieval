#!/usr/bin/env node

import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..')
const CATALOG_PATH = path.join(ROOT, 'research/catalog/experiments.json')
const SUMMARY_PATH = path.join(ROOT, 'research/catalog/experiment-summary.json')
const INVENTORY_PATH = path.join(ROOT, 'data/manifests/artifact-inventory.json')
const STORAGE_BUCKET = 'research-artifacts'
const DRY_RUN = process.argv.includes('--dry-run')
const METADATA_ONLY = process.argv.includes('--metadata-only')
const UPLOAD_RAW = process.env.TRIEVAL_RESEARCH_UPLOAD_RAW === '1'
const UPLOAD_CONCURRENCY = Math.max(1, Math.min(12, Number(process.env.TRIEVAL_RESEARCH_UPLOAD_CONCURRENCY || 4)))

const STATUS_MAP = {
  planned: 'planned',
  complete: 'complete',
  complete_with_caveats: 'complete',
  partial: 'partial',
  blocked: 'failed',
  invalidated: 'invalidated',
}

const MIME_TYPES = {
  '.csv': 'text/csv; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.py': 'text/x-python; charset=utf-8',
  '.sql': 'application/sql; charset=utf-8',
  '.sqlite': 'application/vnd.sqlite3',
  '.sqlite3': 'application/vnd.sqlite3',
  '.svg': 'image/svg+xml',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xml': 'application/xml; charset=utf-8',
  '.zip': 'application/zip',
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function jsonSha(value) {
  return sha256(JSON.stringify(value))
}

function normalizeRepoPath(value) {
  return String(value || '').replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
}

function referenceMatchesPath(reference, candidate) {
  const normalizedReference = normalizeRepoPath(reference)
  const normalizedCandidate = normalizeRepoPath(candidate)
  return normalizedCandidate === normalizedReference || normalizedCandidate.startsWith(`${normalizedReference}/`)
}

function artifactId(repoPath) {
  return sha256(`artifact:${normalizeRepoPath(repoPath)}`)
}

function runId(experimentId, sourceRunKey) {
  return sha256(`run:${experimentId}:${sourceRunKey}`)
}

function extensionFor(repoPath) {
  return path.extname(repoPath).toLowerCase()
}

function mimeTypeFor(repoPath) {
  return MIME_TYPES[extensionFor(repoPath)] || 'application/octet-stream'
}

function previewKindFor(repoPath, available = true) {
  if (!available) return 'unavailable'
  const extension = extensionFor(repoPath)
  if (extension === '.pdf') return 'pdf'
  if (extension === '.html' || extension === '.htm') return 'html'
  if (extension === '.json' || extension === '.jsonl') return 'json'
  if (extension === '.csv' || extension === '.tsv') return 'table'
  if (extension === '.md') return 'markdown'
  if (['.txt', '.mjs', '.js', '.ts', '.tsx', '.py', '.sql', '.xml'].includes(extension)) return 'text'
  if (['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(extension)) return 'image'
  return 'download'
}

function storagePathFor(artifact) {
  const filename = path.basename(artifact.path).replace(/[^a-zA-Z0-9._-]/g, '-') || 'artifact'
  return `sha256/${artifact.sha256.slice(0, 2)}/${artifact.sha256}/${filename}`
}

function isSensitiveArtifact(artifact) {
  return artifact.classification === 'raw-data' || normalizeRepoPath(artifact.path).startsWith('data/raw/')
}

function shouldUploadArtifact(artifact) {
  if (path.basename(artifact.path) === '.gitkeep') return false
  if (isSensitiveArtifact(artifact) && !UPLOAD_RAW) return false
  return true
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (Array.isArray(value) && value.length > 0) {
      const joined = value.filter((item) => typeof item === 'string' && item.trim()).join(', ')
      if (joined) return joined
    }
  }
  return null
}

function integerOrNull(...values) {
  for (const value of values) {
    const numeric = Number(value)
    if (Number.isInteger(numeric) && numeric >= 0) return numeric
  }
  return null
}

function numberOrNull(...values) {
  for (const value of values) {
    const numeric = Number(value)
    if (Number.isFinite(numeric)) return numeric
  }
  return null
}

function timestampOrNull(...values) {
  for (const value of values) {
    if (typeof value !== 'string' || !value.trim()) continue
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return null
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'))
}

async function readSmallJsonArtifact(artifact) {
  if (artifact.bytes > 1_000_000) return null
  try {
    return await readJson(path.join(ROOT, artifact.path))
  } catch {
    return null
  }
}

function inferRunStatus(experiment, summary) {
  const successful = integerOrNull(summary?.successful_count, summary?.completedTasks, summary?.completed)
  const failed = integerOrNull(summary?.failure_count, summary?.failedTasks, summary?.failed)
  if (failed && successful) return 'partial'
  if (failed && !successful) return 'failed'
  return STATUS_MAP[experiment.status] || 'complete'
}

function inferProviderAndModel(plan, summary) {
  const selectedConfig = Array.isArray(plan?.selected_configs) ? plan.selected_configs[0] : null
  const config = plan?.config || summary?.config || selectedConfig || {}
  return {
    provider: firstString(plan?.provider, summary?.provider, config?.provider, plan?.engine),
    model: firstString(
      plan?.model,
      plan?.base_model,
      summary?.model,
      config?.model,
      plan?.requested_models,
    ),
  }
}

function runLabel(planPath, plan) {
  const directoryLabel = path.basename(path.dirname(planPath)).replaceAll(/[-_]+/g, ' ')
  return firstString(plan?.run_id, plan?.experimentName, plan?.name, directoryLabel) || 'Published run'
}

function candidateSummaryFor(planArtifact, evidenceArtifacts) {
  const directory = path.posix.dirname(planArtifact.path)
  const candidates = evidenceArtifacts.filter((artifact) => {
    const basename = path.posix.basename(artifact.path).toLowerCase()
    return path.posix.dirname(artifact.path) === directory && (
      basename === 'summary.json' ||
      basename.endsWith('-summary.json') ||
      basename === 'validated-study-metrics.json' ||
      basename === 'validated-comparison.json'
    )
  })
  return candidates.sort((left, right) => left.path.localeCompare(right.path))[0] || null
}

async function inferRuns(experiments, artifacts, publicationId) {
  const rows = []
  for (const experiment of experiments) {
    const evidenceArtifacts = artifacts.filter((artifact) => referenceMatchesPath(experiment.evidence, artifact.path))
    const planArtifacts = evidenceArtifacts.filter((artifact) => {
      const basename = path.posix.basename(artifact.path).toLowerCase()
      return extensionFor(artifact.path) === '.json' && (
        basename === 'plan.json' ||
        basename === 'experiment-plan.json' ||
        basename.endsWith('-plan.json')
      )
    }).slice(0, 40)

    for (const planArtifact of planArtifacts) {
      const plan = await readSmallJsonArtifact(planArtifact)
      if (!plan || typeof plan !== 'object' || Array.isArray(plan)) continue
      const summaryArtifact = candidateSummaryFor(planArtifact, evidenceArtifacts)
      const summary = summaryArtifact ? await readSmallJsonArtifact(summaryArtifact) : null
      const sourceRunKey = normalizeRepoPath(planArtifact.path)
      const { provider, model } = inferProviderAndModel(plan, summary)
      const usage = summary?.usage || summary?.cumulative_provider_ledger || {}

      rows.push({
        run_id: runId(experiment.id, sourceRunKey),
        experiment_id: experiment.id,
        source_run_key: sourceRunKey,
        label: runLabel(planArtifact.path, plan),
        status: inferRunStatus(experiment, summary),
        provider,
        model,
        started_at: timestampOrNull(plan.generated_at, plan.createdAt, plan.started_at),
        completed_at: timestampOrNull(summary?.generated_at, summary?.completedAt, summary?.completed_at),
        planned_units: integerOrNull(plan.condition_count, plan.planned, experiment.planned),
        completed_units: integerOrNull(summary?.successful_count, summary?.completedTasks, summary?.completed, experiment.completed),
        failed_units: integerOrNull(summary?.failure_count, summary?.failedTasks, summary?.failed),
        parameters: plan,
        metrics: summary && typeof summary === 'object' && !Array.isArray(summary) ? summary : {},
        usage: usage && typeof usage === 'object' && !Array.isArray(usage) ? usage : {},
        cost_usd: numberOrNull(summary?.cost_usd, summary?.total_cost_usd),
        runtime_ms: integerOrNull(summary?.elapsed_ms, summary?.runtime_ms),
        error_summary: firstString(summary?.error, summary?.error_message),
        source_plan_repo_path: planArtifact.path,
        source_summary_repo_path: summaryArtifact?.path || null,
        publication_id: publicationId,
        is_current: true,
      })
    }

    if (planArtifacts.length > 0) continue

    const fallbackArtifacts = evidenceArtifacts.filter((artifact) => {
      const basename = path.posix.basename(artifact.path).toLowerCase()
      return artifact.bytes <= 600_000 && extensionFor(artifact.path) === '.json' && (
        basename === 'summary.json' ||
        basename.endsWith('-summary.json') ||
        basename.endsWith('-report.json') ||
        basename.startsWith('validated-') ||
        normalizeRepoPath(artifact.path) === normalizeRepoPath(experiment.evidence)
      )
    }).slice(0, 20)

    for (const summaryArtifact of fallbackArtifacts) {
      const summary = await readSmallJsonArtifact(summaryArtifact)
      if (!summary || typeof summary !== 'object' || Array.isArray(summary)) continue
      const sourceRunKey = normalizeRepoPath(summaryArtifact.path)
      const { provider, model } = inferProviderAndModel({}, summary)
      rows.push({
        run_id: runId(experiment.id, sourceRunKey),
        experiment_id: experiment.id,
        source_run_key: sourceRunKey,
        label: path.posix.basename(path.posix.dirname(summaryArtifact.path)).replaceAll(/[-_]+/g, ' ') || 'Published result',
        status: inferRunStatus(experiment, summary),
        provider,
        model,
        started_at: timestampOrNull(summary.createdAt, summary.started_at),
        completed_at: timestampOrNull(summary.generated_at, summary.completedAt, summary.completed_at),
        planned_units: integerOrNull(summary.condition_count, summary.planned, experiment.planned),
        completed_units: integerOrNull(summary.successful_count, summary.completedTasks, summary.completed, experiment.completed),
        failed_units: integerOrNull(summary.failure_count, summary.failedTasks, summary.failed),
        parameters: {},
        metrics: summary,
        usage: summary.usage && typeof summary.usage === 'object' ? summary.usage : {},
        cost_usd: numberOrNull(summary.cost_usd, summary.total_cost_usd),
        runtime_ms: integerOrNull(summary.elapsed_ms, summary.runtime_ms),
        error_summary: firstString(summary.error, summary.error_message),
        source_plan_repo_path: null,
        source_summary_repo_path: summaryArtifact.path,
        publication_id: publicationId,
        is_current: true,
      })
    }
  }
  return rows
}

function buildExperimentRows(experiments, publicationId, sourceCommitSha, catalogSha256) {
  return experiments.map((experiment) => ({
    experiment_id: experiment.id,
    occurred_on: experiment.date,
    era: experiment.era,
    study_slug: experiment.study,
    activity_type: experiment.activity_type,
    name: experiment.name,
    question: experiment.question,
    design: experiment.design,
    model_summary: experiment.models,
    sample_summary: experiment.sample,
    planned_units: experiment.planned,
    completed_units: experiment.completed,
    status: experiment.status,
    key_result: experiment.key_result,
    limitations: experiment.limitations,
    pipeline_repo_path: normalizeRepoPath(experiment.pipeline),
    evidence_repo_path: normalizeRepoPath(experiment.evidence),
    tags: [...new Set([experiment.study, experiment.activity_type])],
    catalog_record: experiment,
    publication_id: publicationId,
    source_commit_sha: sourceCommitSha,
    catalog_sha256: catalogSha256,
    is_current: true,
  }))
}

function buildArtifactRows(artifacts, publicationId, existingArtifacts = new Map()) {
  return artifacts.map((artifact) => {
    const id = artifactId(artifact.path)
    const existing = existingArtifacts.get(id)
    const uploadable = shouldUploadArtifact(artifact)
    const hasCurrentUpload = existing?.sha256 === artifact.sha256 && existing.storage_path
    const storagePath = hasCurrentUpload
      ? existing.storage_path
      : (!METADATA_ONLY && uploadable ? storagePathFor(artifact) : null)
    const storageBucket = storagePath ? STORAGE_BUCKET : null
    return {
      artifact_id: id,
      repo_path: normalizeRepoPath(artifact.path),
      collection_slug: artifact.collection,
      classification: artifact.classification,
      filename: path.basename(artifact.path),
      extension: extensionFor(artifact.path).replace(/^\./, '') || null,
      mime_type: mimeTypeFor(artifact.path),
      preview_kind: previewKindFor(artifact.path, Boolean(storagePath)),
      size_bytes: artifact.bytes,
      sha256: artifact.sha256,
      storage_bucket: storageBucket,
      storage_path: storagePath,
      is_sensitive: isSensitiveArtifact(artifact),
      is_current: true,
      metadata: {
        upload_policy: uploadable ? 'publishable' : 'metadata_only',
      },
      publication_id: publicationId,
    }
  })
}

function buildArtifactLinks(experiments, artifacts, publicationId) {
  const links = []
  for (const experiment of experiments) {
    for (const artifact of artifacts) {
      const matchesPipeline = referenceMatchesPath(experiment.pipeline, artifact.path)
      const matchesEvidence = referenceMatchesPath(experiment.evidence, artifact.path)
      if (!matchesPipeline && !matchesEvidence) continue

      const role = matchesPipeline ? 'pipeline' : 'evidence'
      const exactReference = normalizeRepoPath(artifact.path) === normalizeRepoPath(
        matchesPipeline ? experiment.pipeline : experiment.evidence,
      )
      links.push({
        experiment_id: experiment.id,
        artifact_id: artifactId(artifact.path),
        role,
        run_id: null,
        is_primary: exactReference,
        display_order: exactReference ? 0 : 10,
        is_current: true,
        publication_id: publicationId,
      })
    }
  }
  return links
}

function sourceCommitSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

function serviceHeaders(extra = {}) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  }
}

async function supabaseRequest(relativePath, options = {}) {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
  const response = await fetch(`${baseUrl}${relativePath}`, {
    ...options,
    headers: serviceHeaders(options.headers),
  })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(`Supabase request failed (${response.status}) for ${relativePath}: ${body.slice(0, 800)}`)
  }
  if (response.status === 204) return null
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

async function insertPublication(row) {
  const rows = await supabaseRequest('/rest/v1/research_publications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  })
  return rows[0]
}

async function updatePublication(publicationId, patch) {
  await supabaseRequest(`/rest/v1/research_publications?publication_id=eq.${encodeURIComponent(publicationId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(patch),
  })
}

async function markOtherRowsStale(table, publicationId) {
  const publicationFilter = encodeURIComponent(`(publication_id.neq.${publicationId},publication_id.is.null)`)
  await supabaseRequest(`/rest/v1/${table}?is_current=eq.true&or=${publicationFilter}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ is_current: false }),
  })
}

async function upsertRows(table, rows, conflictColumns, chunkSize = 250) {
  for (let index = 0; index < rows.length; index += chunkSize) {
    const chunk = rows.slice(index, index + chunkSize)
    const query = conflictColumns ? `?on_conflict=${encodeURIComponent(conflictColumns)}` : ''
    await supabaseRequest(`/rest/v1/${table}${query}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    })
  }
}

async function loadExistingArtifacts() {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const page = await supabaseRequest(
      `/rest/v1/research_artifacts?select=artifact_id,sha256,storage_bucket,storage_path&limit=1000&offset=${offset}`,
      { method: 'GET' },
    )
    rows.push(...page)
    if (page.length < 1000) break
  }
  return new Map(rows.map((row) => [row.artifact_id, row]))
}

async function uploadArtifact(artifact, artifactRow) {
  const absolutePath = path.join(ROOT, artifact.path)
  const body = await fs.readFile(absolutePath)
  const encodedPath = artifactRow.storage_path.split('/').map(encodeURIComponent).join('/')
  await supabaseRequest(`/storage/v1/object/${STORAGE_BUCKET}/${encodedPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': artifactRow.mime_type,
      'x-upsert': 'true',
    },
    body,
  })
}

async function uploadChangedArtifacts(artifacts, artifactRows, existingArtifacts) {
  if (METADATA_ONLY) return 0
  const artifactByPath = new Map(artifacts.map((artifact) => [normalizeRepoPath(artifact.path), artifact]))
  const queue = artifactRows.filter((row) => {
    if (!row.storage_path) return false
    const existing = existingArtifacts.get(row.artifact_id)
    return !existing || existing.sha256 !== row.sha256 || !existing.storage_path
  })
  let cursor = 0
  let uploaded = 0
  const workers = Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, async () => {
    while (cursor < queue.length) {
      const row = queue[cursor]
      cursor += 1
      const artifact = artifactByPath.get(row.repo_path)
      if (!artifact) continue
      await uploadArtifact(artifact, row)
      uploaded += 1
    }
  })
  await Promise.all(workers)
  return uploaded
}

const [experiments, summary, inventory] = await Promise.all([
  readJson(CATALOG_PATH),
  readJson(SUMMARY_PATH),
  readJson(INVENTORY_PATH),
])

const commitSha = sourceCommitSha()
const catalogSha = jsonSha(experiments)
const inventorySha = jsonSha(inventory)
const publicationId = randomUUID()
const inferredRuns = await inferRuns(experiments, inventory.artifacts, publicationId)
const links = buildArtifactLinks(experiments, inventory.artifacts, publicationId)
const uploadCandidateCount = inventory.artifacts.filter(shouldUploadArtifact).length
const uploadCandidateBytes = inventory.artifacts
  .filter(shouldUploadArtifact)
  .reduce((total, artifact) => total + artifact.bytes, 0)

if (DRY_RUN) {
  process.stdout.write(`${JSON.stringify({
    mode: 'dry-run',
    source_commit_sha: commitSha,
    experiments: experiments.length,
    artifacts: inventory.artifacts.length,
    artifact_links: links.length,
    inferred_runs: inferredRuns.length,
    upload_candidates: uploadCandidateCount,
    upload_candidate_bytes: uploadCandidateBytes,
    raw_upload_enabled: UPLOAD_RAW,
  }, null, 2)}\n`)
  process.exit(0)
}

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to publish research data.')
}

const publication = await insertPublication({
  publication_id: publicationId,
  source_commit_sha: commitSha,
  catalog_sha256: catalogSha,
  inventory_sha256: inventorySha,
  source_generated_at: summary.generated_at || inventory.generated_at || null,
  status: 'running',
  experiment_count: experiments.length,
  artifact_count: inventory.artifacts.length,
  linked_artifact_count: links.length,
  inferred_run_count: inferredRuns.length,
  summary: {
    catalog_summary: summary,
    inventory_totals: inventory.totals,
    raw_upload_enabled: UPLOAD_RAW,
    metadata_only: METADATA_ONLY,
  },
})

try {
  const existingArtifacts = await loadExistingArtifacts()
  const experimentRows = buildExperimentRows(experiments, publicationId, commitSha, catalogSha)
  const artifactRows = buildArtifactRows(inventory.artifacts, publicationId, existingArtifacts)
  const uploadedArtifactCount = await uploadChangedArtifacts(inventory.artifacts, artifactRows, existingArtifacts)

  await upsertRows('research_experiments', experimentRows, 'experiment_id')
  await upsertRows('research_experiment_runs', inferredRuns, 'run_id')
  await upsertRows('research_artifacts', artifactRows, 'artifact_id')
  await upsertRows(
    'research_experiment_artifacts',
    links,
    'experiment_id,artifact_id,role',
  )

  for (const table of [
    'research_experiment_artifacts',
    'research_experiment_runs',
    'research_artifacts',
    'research_experiments',
  ]) {
    await markOtherRowsStale(table, publicationId)
  }

  await updatePublication(publication.publication_id, {
    status: 'complete',
    uploaded_artifact_count: uploadedArtifactCount,
    completed_at: new Date().toISOString(),
  })

  process.stdout.write(
    `Published ${experiments.length} experiments, ${inferredRuns.length} inferred runs, ` +
    `${inventory.artifacts.length} artifact records, and ${links.length} experiment links. ` +
    `Uploaded ${uploadedArtifactCount} changed artifacts.\n`,
  )
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  await updatePublication(publication.publication_id, {
    status: 'failed',
    error_message: message.slice(0, 4000),
    completed_at: new Date().toISOString(),
  }).catch(() => {})
  throw error
}
