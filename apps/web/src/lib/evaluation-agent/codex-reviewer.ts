import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { Judge } from '@/lib/types'
import type { EvaluationDepth, ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'
import type { ControlledRepresentationArtifact } from '@/lib/media/controlled-representations'
import {
  buildCodexReviewerPrompt,
  buildCodexReviewerResult,
  parseProductionReviewerJson,
} from './gemini-production-reviewer'

type Json = Record<string, unknown>

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex')
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function buildCodexOutputSchema(settings: EffectiveEvaluationSettings, requestedOutputFields: string[] = ['score']) {
  const fields = new Set(['score', ...requestedOutputFields])
  const scores: Json = {}
  const reasoning: Json = {}
  settings.evaluation_metrics.forEach((metric) => {
    scores[metric.id] = { type: 'number', minimum: metric.min_score ?? 1, maximum: metric.max_score ?? 10 }
    reasoning[metric.id] = { type: 'string' }
  })
  const properties: Json = {
    scores: { type: 'object', properties: scores, required: settings.evaluation_metrics.map((metric) => metric.id), additionalProperties: false },
    decision: { type: 'string', enum: ['pass', 'fail'] },
    recommend_vote: { type: 'string', enum: ['Y', 'N'] },
  }
  const required = ['scores', 'decision', 'recommend_vote']
  if (fields.has('reasoning')) {
    properties.criterion_reasoning = { type: 'object', properties: reasoning, required: settings.evaluation_metrics.map((metric) => metric.id), additionalProperties: false }
    required.push('criterion_reasoning')
  }
  if (fields.has('evidence')) {
    properties.pros = { type: 'array', items: { type: 'string' } }
    properties.cons = { type: 'array', items: { type: 'string' } }
    required.push('pros', 'cons')
  }
  if (fields.has('recommendations')) {
    properties.recommendations = { type: 'array', items: { type: 'string' } }
    required.push('recommendations')
  }
  if (fields.has('risks')) {
    properties.rejection_reasons = { type: 'array', items: { type: 'string' } }
    required.push('rejection_reasons')
  }
  if (fields.has('reasoning') || fields.has('evidence') || fields.has('recommendations') || fields.has('risks')) {
    properties.comments = { type: 'string' }
    required.push('comments')
  }
  return {
    type: 'object',
    additionalProperties: false,
    properties,
    required,
  }
}

async function getCodexConnection(db: SupabaseClient) {
  const { data, error } = await db
    .from('provider_connections')
    .select('connection_id, default_model, status, enabled')
    .eq('provider', 'codex')
    .maybeSingle()
  if (error) throw new Error(`Could not load Codex connection: ${error.message}`)
  if (!data?.enabled || data.status !== 'ready') {
    throw new Error('Codex is not ready. Connect and verify the Linux worker before starting this evaluation.')
  }
  return data as { connection_id: string; default_model: string | null; status: string; enabled: boolean }
}

function pageStoragePaths(artifact: ControlledRepresentationArtifact): string[] {
  return artifact.pages
    .filter((page) => Boolean(page.image_storage_path))
    .map((page) => page.image_storage_path as string)
}

async function admitCodexReviewerJob(input: {
  db: SupabaseClient
  jobId: string
  userId: string
  connectionId: string
  inputBundleId: string
  judge: Judge
  index: number
  model: string | null
  prompt: string
  schema: Json
  artifact: ControlledRepresentationArtifact
}) {
  const inputReference = {
    kind: 'controlled_evaluation_reviewer',
    deck_id: input.artifact.deck_id,
    input_bundle_id: input.inputBundleId,
    artifact_id: input.artifact.artifact_id,
    representation_id: input.artifact.representation_id,
    representation_version: input.artifact.representation_version,
    source_sha256: input.artifact.source_sha256,
    artifact_sha256: input.artifact.artifact_sha256,
    storage_prefix: input.artifact.storage_prefix,
    page_storage_paths: pageStoragePaths(input.artifact),
    prompt: input.prompt,
    prompt_sha256: hashJson(input.prompt),
    output_schema: input.schema,
    output_schema_sha256: hashJson(input.schema),
    reasoning_effort: 'medium',
  }
  const deadline = Date.now() + 30 * 60 * 1000
  for (;;) {
    const { data, error } = await input.db.rpc('admit_provider_job', {
      p_user_id: input.userId,
      p_provider: 'codex',
      p_connection_id: input.connectionId,
      p_evaluation_job_id: input.jobId,
      p_model: input.model,
      p_estimated_tokens: Math.max(2500, Math.ceil(input.prompt.length / 3)),
      p_idempotency_key: `evaluation:${input.jobId}:codex:${input.index}:${input.judge.judge_id}`,
      p_input_reference: inputReference,
      p_metadata: {
        pipeline: 'controlled_codex_reviewer',
        judge_id: input.judge.judge_id,
        representation_id: input.artifact.representation_id,
      },
    })
    if (error) throw new Error(`Could not queue Codex reviewer: ${error.message}`)
    const admission = (Array.isArray(data) ? data[0] : data) as { provider_job_id?: string; job_status?: string; error_code?: string } | null
    if (
      admission?.provider_job_id
      && ['queued', 'leased', 'running', 'succeeded'].includes(admission.job_status || '')
    ) {
      // A parent evaluation may be resumed after Vercel terminates its
      // request. Reuse the durable provider job instead of treating the
      // existing idempotency key as a new admission.
      return admission.provider_job_id
    }

    // The control plane deliberately rejects rather than queues over-limit
    // admissions. Wait here so multiple uploaded decks can share the worker
    // without one failing simply because another deck is currently running.
    if (admission?.error_code === 'CONCURRENCY_LIMIT' && Date.now() < deadline) {
      await sleep(1500)
      continue
    }
    throw new Error(admission?.error_code || 'Codex reviewer job was rejected by the provider control plane.')
  }
}

async function waitForCodexJob(db: SupabaseClient, providerJobId: string): Promise<{ text: string; model: string | null; usage: unknown }> {
  const deadline = Date.now() + 30 * 60 * 1000
  for (;;) {
    const { data: job, error } = await db
      .from('provider_jobs')
      .select('status, model_requested, model_resolved, redacted_error_message')
      .eq('provider_job_id', providerJobId)
      .single()
    if (error) throw new Error(`Could not read Codex job status: ${error.message}`)
    if (job.status === 'failed' || job.status === 'cancelled' || job.status === 'expired') {
      throw new Error(job.redacted_error_message || `Codex job ${job.status}`)
    }
    if (job.status === 'succeeded') {
      const { data: usage, error: usageError } = await db
        .from('provider_usage_events')
        .select('raw_usage')
        .eq('provider_job_id', providerJobId)
        .maybeSingle()
      if (usageError) throw new Error(`Could not load Codex output: ${usageError.message}`)
      const rawUsage = usage?.raw_usage && typeof usage.raw_usage === 'object' ? usage.raw_usage as Json : {}
      const result = rawUsage.result && typeof rawUsage.result === 'object' ? rawUsage.result as Json : {}
      if (typeof result.text !== 'string') throw new Error('Codex completed without a reviewer response.')
      return {
        text: result.text,
        model: typeof job.model_resolved === 'string' ? job.model_resolved : typeof job.model_requested === 'string' ? job.model_requested : null,
        usage: rawUsage,
      }
    }
    if (Date.now() >= deadline) throw new Error('Timed out waiting for Codex reviewer jobs.')
    await sleep(1500)
  }
}

export async function runCodexProductionReviewerPanel(input: {
  db: SupabaseClient
  jobId: string
  userId: string
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
  evaluationDepth: EvaluationDepth
  artifact: ControlledRepresentationArtifact
  inputBundleId: string
  concurrency?: number
  requestedOutputFields?: string[]
  customOutputInstruction?: string | null
}): Promise<ReviewerEvaluationResult[]> {
  if (input.judges.length === 0) return []
  const connection = await getCodexConnection(input.db)
  const schema = buildCodexOutputSchema(input.settings, input.requestedOutputFields)
  const schemaStoragePath = `evaluation-jobs/${input.jobId}/${input.artifact.artifact_id}/output-schema.json`
  const { error: schemaStorageError } = await input.db.storage.from('evaluation-inputs').upload(
    schemaStoragePath,
    new TextEncoder().encode(JSON.stringify(schema, null, 2)),
    { contentType: 'application/json', upsert: true },
  )
  if (schemaStorageError) throw new Error(`Could not store Codex output schema: ${schemaStorageError.message}`)
  await input.db.from('evaluation_input_bundles').update({
    schema_storage_path: schemaStoragePath,
    output_schema_sha256: hashJson(schema),
  }).eq('input_bundle_id', input.inputBundleId)
  const results: ReviewerEvaluationResult[] = []
  let resolvedModel: string | null = null
  const batchSize = Math.max(1, Math.min(input.concurrency || 1, input.judges.length || 1))
  for (let start = 0; start < input.judges.length; start += batchSize) {
    const batch = await Promise.all(input.judges.slice(start, start + batchSize).map(async (judge, offset) => {
      const index = start + offset
      const prompt = buildCodexReviewerPrompt({
        judge,
        evidence: input.evidence,
        settings: input.settings,
        evaluationDepth: input.evaluationDepth,
        representationId: input.artifact.representation_id,
        requestedOutputFields: input.requestedOutputFields,
        customOutputInstruction: input.customOutputInstruction,
      })
      const providerJobId = await admitCodexReviewerJob({
        db: input.db,
        jobId: input.jobId,
        userId: input.userId,
        inputBundleId: input.inputBundleId,
        judge,
        index,
        connectionId: connection.connection_id,
        model: connection.default_model,
        prompt,
        schema,
        artifact: input.artifact,
      })
      return { judge, prompt, providerJobId }
    }))
    const completedBatch = await Promise.all(batch.map(async (item) => ({
      item,
      completed: await waitForCodexJob(input.db, item.providerJobId),
    })))
    for (const { item, completed } of completedBatch) {
      resolvedModel = resolvedModel || completed.model
      const parsed = parseProductionReviewerJson(completed.text)
      results.push(buildCodexReviewerResult({
        judge: item.judge,
        settings: input.settings,
        prompt: item.prompt,
        raw: parsed,
        model: completed.model || connection.default_model || 'codex-default',
        evaluationDepth: input.evaluationDepth,
        requestedOutputFields: input.requestedOutputFields,
      }))
    }
  }

  await input.db.from('evaluation_input_bundles').update({
    provider: 'codex',
    model: resolvedModel || connection.default_model,
    reasoning_effort: 'medium',
    generation_settings: {
      provider: 'codex',
      concurrency: input.concurrency || 1,
      output_schema: schema,
    },
  }).eq('input_bundle_id', input.inputBundleId)

  return results
}
