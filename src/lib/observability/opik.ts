import { AsyncLocalStorage } from 'node:async_hooks'
import type { Opik as OpikClient, Span, Trace } from 'opik'
import {
  OPIK_OBSERVABILITY_CONFIG,
  resolveOpikProjectName,
  resolveOpikWorkspace,
  type TrievalObservabilityProject,
} from '@/lib/observability/config'
import { errorToTraceInfo, redactForTrace } from '@/lib/observability/redaction'

export type TrievalSpanType = 'general' | 'tool' | 'llm' | 'guardrail'

type TraceContext = {
  client: OpikClient | null
  trace: Trace | null
  span: Span | null
  project: TrievalObservabilityProject
}

type OpikJsonValue = Parameters<Trace['update']>[0]['output']

type TraceOptions<T> = {
  project: TrievalObservabilityProject
  name: string
  input?: unknown
  output?: (result: T) => unknown
  metadata?: Record<string, unknown>
  tags?: string[]
  threadId?: string
}

type SpanOptions<T> = {
  name: string
  type?: TrievalSpanType
  input?: unknown
  output?: (result: T) => unknown
  metadata?: Record<string, unknown>
  tags?: string[]
  provider?: string
  model?: string
  usage?: Record<string, number>
}

const traceStorage = new AsyncLocalStorage<TraceContext>()
const clients = new Map<string, Promise<OpikClient | null>>()

function isTracingDisabled() {
  return OPIK_OBSERVABILITY_CONFIG.disableInTest && process.env.NODE_ENV === 'test'
}

function baseMetadata(project: TrievalObservabilityProject) {
  return {
    app: 'trieval',
    observability_project: project,
    node_env: process.env.NODE_ENV || 'development',
    vercel_env: process.env.VERCEL_ENV || null,
    git_sha: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_SHA || null,
  }
}

async function createClient(project: TrievalObservabilityProject): Promise<OpikClient | null> {
  if (isTracingDisabled()) return null

  try {
    const { Opik, disableLogger } = await import('opik')
    if (OPIK_OBSERVABILITY_CONFIG.disableSdkLogger) disableLogger()
    return new Opik({
      apiKey: process.env.OPIK_API_KEY || '',
      apiUrl: OPIK_OBSERVABILITY_CONFIG.apiUrl,
      projectName: resolveOpikProjectName(project),
      workspaceName: resolveOpikWorkspace(),
      batchDelayMs: OPIK_OBSERVABILITY_CONFIG.batchDelayMs,
      holdUntilFlush: OPIK_OBSERVABILITY_CONFIG.holdUntilFlush,
    })
  } catch (error) {
    console.warn('[observability] Opik client disabled:', error instanceof Error ? error.message : error)
    return null
  }
}

async function getClient(project: TrievalObservabilityProject): Promise<OpikClient | null> {
  const name = resolveOpikProjectName(project)
  const existing = clients.get(name)
  if (existing) return existing

  const created = createClient(project)
  clients.set(name, created)
  return created
}

async function flushClient(client: OpikClient | null) {
  if (!client) return
  try {
    await client.flush({ silent: true })
  } catch (error) {
    console.warn('[observability] Opik flush failed:', error instanceof Error ? error.message : error)
  }
}

function safeData(value: unknown): OpikJsonValue {
  return redactForTrace(value) as OpikJsonValue
}

function mergeMetadata(project: TrievalObservabilityProject, metadata?: Record<string, unknown>) {
  return safeData({
    ...baseMetadata(project),
    ...(metadata || {}),
  }) as Record<string, unknown>
}

export function getActiveOpikTraceIds() {
  const context = traceStorage.getStore()
  if (!context?.trace) return null
  return {
    traceId: context.trace.data.id,
    spanId: context.span?.data.id || null,
    project: resolveOpikProjectName(context.project),
  }
}

export async function withOpikTrace<T>(
  options: TraceOptions<T>,
  fn: () => Promise<T>
): Promise<T> {
  const activeContext = traceStorage.getStore()
  if (activeContext?.trace && activeContext.project === options.project) {
    return withOpikSpan({
      name: options.name,
      type: 'general',
      input: options.input,
      output: options.output,
      metadata: options.metadata,
      tags: options.tags,
    }, fn)
  }

  const client = await getClient(options.project)
  const trace = client?.trace({
    name: options.name,
    projectName: resolveOpikProjectName(options.project),
    threadId: options.threadId,
    tags: options.tags,
    input: safeData(options.input),
    metadata: mergeMetadata(options.project, options.metadata),
  }) || null

  const context: TraceContext = {
    client,
    trace,
    span: null,
    project: options.project,
  }

  return traceStorage.run(context, async () => {
    try {
      const result = await fn()
      trace?.update({
        output: safeData(options.output ? options.output(result) : result),
        metadata: mergeMetadata(options.project, {
          ...(options.metadata || {}),
          status: 'completed',
        }),
      })
      trace?.end()
      return result
    } catch (error) {
      trace?.update({
        metadata: mergeMetadata(options.project, {
          ...(options.metadata || {}),
          status: 'failed',
        }),
        errorInfo: errorToTraceInfo(error),
      })
      trace?.end()
      throw error
    } finally {
      await flushClient(client)
    }
  })
}

export async function withOpikSpan<T>(
  options: SpanOptions<T>,
  fn: () => Promise<T>
): Promise<T> {
  const context = traceStorage.getStore()
  const parent = context?.span || context?.trace
  if (!context || !parent) return fn()

  const span = parent.span({
    name: options.name,
    type: options.type || 'general',
    input: safeData(options.input),
    metadata: mergeMetadata(context.project, options.metadata),
    tags: options.tags,
    provider: options.provider,
    model: options.model,
    usage: options.usage,
  })

  return traceStorage.run({ ...context, span }, async () => {
    try {
      const result = await fn()
      span.update({
        output: safeData(options.output ? options.output(result) : result),
        usage: options.usage,
        metadata: mergeMetadata(context.project, {
          ...(options.metadata || {}),
          status: 'completed',
        }),
      })
      span.end()
      return result
    } catch (error) {
      span.update({
        metadata: mergeMetadata(context.project, {
          ...(options.metadata || {}),
          status: 'failed',
        }),
        errorInfo: errorToTraceInfo(error),
      })
      span.end()
      throw error
    }
  })
}

export async function flushOpikProject(project: TrievalObservabilityProject) {
  await flushClient(await getClient(project))
}
