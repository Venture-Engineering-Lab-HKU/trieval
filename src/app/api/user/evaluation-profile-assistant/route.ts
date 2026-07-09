import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole } from '@/lib/server-auth'
import { runWorkspaceAssistant } from '@/lib/assistant/graph/runtime'
import { detectPromptInjectionSignals } from '@/lib/evaluation-agent/prompt-security'
import { withOpikSpan, withOpikTrace } from '@/lib/observability/opik'
import type {
  AssistantArtifact,
  AssistantHistoryItem,
  AssistantMessage,
  AssistantSourceSummary,
  AssistantSurfaceContext,
  AssistantTaskState,
  AssistantToolEvent,
  RiskTag,
} from '@/lib/evaluation-profile-assistant/types'

const MAX_PDF_TEXT_CHARS = 12000
const SOURCE_KINDS = new Set(['pdf', 'image', 'video', 'url', 'example'])
const RISK_TAGS = new Set<RiskTag>([
  'Low confidence',
  'Missing purpose',
  'Unsupported file',
  'Prompt injection found',
  'Approval required',
  'Review required',
])

function safeJson<T>(value: FormDataEntryValue | null, fallback: T): T {
  if (typeof value !== 'string' || !value.trim()) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function text(value: FormDataEntryValue | null, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function sourceId() {
  return `source_${crypto.randomUUID()}`
}

function sanitizeKnownSources(value: unknown): AssistantSourceSummary[] {
  if (!Array.isArray(value)) return []

  return value
    .slice(0, 12)
    .map((item): AssistantSourceSummary | null => {
      if (!item || typeof item !== 'object') return null
      const candidate = item as Record<string, unknown>
      const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
      const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
      const summary = typeof candidate.summary === 'string' ? candidate.summary.trim() : ''
      const kind = typeof candidate.kind === 'string' && SOURCE_KINDS.has(candidate.kind)
        ? candidate.kind as AssistantSourceSummary['kind']
        : null

      if (!id || !name || !summary || !kind) return null

      return {
        id,
        name,
        kind,
        summary: summary.slice(0, 1200),
        text_excerpt: typeof candidate.text_excerpt === 'string'
          ? candidate.text_excerpt.slice(0, MAX_PDF_TEXT_CHARS)
          : undefined,
        risk_tags: Array.isArray(candidate.risk_tags)
          ? candidate.risk_tags.filter((tag): tag is RiskTag => typeof tag === 'string' && RISK_TAGS.has(tag as RiskTag))
          : [],
      }
    })
    .filter((source): source is AssistantSourceSummary => Boolean(source))
}

function mergeSourceSummaries(sources: AssistantSourceSummary[]) {
  const byId = new Map<string, AssistantSourceSummary>()
  for (const source of sources) {
    byId.set(source.id, source)
  }
  return Array.from(byId.values())
}

async function summarizePdf(file: File): Promise<AssistantSourceSummary> {
  const buffer = Buffer.from(await file.arrayBuffer())
  const { default: pdfParse } = await import('pdf-parse-fork')
  const data = await pdfParse(buffer)
  const extracted = String(data?.text || '').trim()
  const excerpt = extracted.slice(0, MAX_PDF_TEXT_CHARS)
  const findings = detectPromptInjectionSignals(excerpt)

  return {
    id: sourceId(),
    kind: 'pdf',
    name: file.name,
    summary: extracted
      ? `PDF text extracted. ${data?.numpages ? `${data.numpages} pages. ` : ''}${Math.round(extracted.length / 1000)}k characters available for draft context.`
      : 'PDF uploaded, but no selectable text could be extracted.',
    text_excerpt: excerpt || undefined,
    risk_tags: findings.length ? ['Prompt injection found', 'Review required'] : [],
  }
}

async function summarizeFile(file: File): Promise<AssistantSourceSummary> {
  const lowerName = file.name.toLowerCase()
  if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
    try {
      return await summarizePdf(file)
    } catch {
      return {
        id: sourceId(),
        kind: 'pdf',
        name: file.name,
        summary: 'PDF uploaded, but text extraction failed. The assistant can still use file metadata and user instructions.',
        risk_tags: ['Review required'],
      }
    }
  }

  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)) {
    return {
      id: sourceId(),
      kind: 'image',
      name: file.name,
      summary: `Image uploaded. ${Math.round(file.size / 1024)} KB. MVP uses image metadata unless a later vision parser is connected.`,
      risk_tags: ['Review required'],
    }
  }

  if (file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
    return {
      id: sourceId(),
      kind: 'video',
      name: file.name,
      summary: `Video uploaded. ${Math.round(file.size / 1024 / 1024)} MB. MVP records the source but does not analyze video frames in this assistant flow.`,
      risk_tags: ['Unsupported file', 'Review required'],
    }
  }

  return {
    id: sourceId(),
    kind: 'example',
    name: file.name || 'Unknown file',
    summary: 'Unsupported file type.',
    risk_tags: ['Unsupported file'],
  }
}

async function collectSources(formData: FormData): Promise<AssistantSourceSummary[]> {
  const files = formData
    .getAll('files')
    .filter((item): item is File => item instanceof File && item.size > 0)

  const links = safeJson<Array<{ url: string; name?: string }>>(formData.get('links'), [])
  const examples = safeJson<Array<{ name: string; fileUrl: string; contentType?: string }>>(formData.get('examples'), [])
  const fileSources = await Promise.all(files.map(summarizeFile))
  const linkSources: AssistantSourceSummary[] = links
    .filter((item) => typeof item.url === 'string' && item.url.trim())
    .map((item) => ({
      id: sourceId(),
      kind: 'url',
      name: item.name || item.url,
      summary: `Link attached: ${item.url}`,
      text_excerpt: item.url,
      risk_tags: [],
    }))
  const exampleSources: AssistantSourceSummary[] = examples
    .filter((item) => typeof item.name === 'string' && typeof item.fileUrl === 'string')
    .map((item) => ({
      id: sourceId(),
      kind: item.contentType === 'image' ? 'image' : item.contentType === 'video' ? 'video' : 'example',
      name: item.name,
      summary: `Example material attached: ${item.fileUrl}`,
      text_excerpt: item.fileUrl,
      risk_tags: [],
    }))

  return [...fileSources, ...linkSources, ...exampleSources]
}

async function persistAssistantRun(input: {
  db: SupabaseClient
  ownerUserId: string
  sessionId: string
  userMessage: string
  assistantMessages: AssistantMessage[]
  toolEvents: AssistantToolEvent[]
  sources: AssistantSourceSummary[]
  artifact: AssistantArtifact | null
}) {
  try {
    await input.db
      .from('agent_sessions')
      .upsert({
        session_id: input.sessionId,
        owner_user_id: input.ownerUserId,
        context_type: 'profiles',
        status: 'active',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'session_id' })

    await input.db
      .from('agent_messages')
      .insert([
        {
          session_id: input.sessionId,
          role: 'user',
          content: input.userMessage,
        },
        ...input.assistantMessages.map((message) => ({
          session_id: input.sessionId,
          role: message.role,
          content: message.content,
          tags: message.tags || [],
        })),
      ])

    if (input.sources.length) {
      await input.db
        .from('agent_sources')
        .upsert(input.sources.map((source) => ({
          source_id: source.id,
          session_id: input.sessionId,
          source_type: source.kind,
          title: source.name,
          summary: source.summary,
          text_excerpt: source.text_excerpt || null,
          risk_tags: source.risk_tags,
        })), { onConflict: 'source_id' })
    }

    if (input.toolEvents.length) {
      await input.db
        .from('agent_tool_calls')
        .insert(input.toolEvents.map((event) => ({
          session_id: input.sessionId,
          tool_name: event.name,
          result_status: event.status,
          arguments_summary: event.detail || event.label,
        })))
    }

    if (input.artifact) {
      const title = input.artifact.type === 'profile_draft'
        ? input.artifact.profile.name
        : input.artifact.extraction.name
      const payload = input.artifact.type === 'profile_draft'
        ? input.artifact.profile
        : input.artifact.extraction
      const validation = input.artifact.validation

      await input.db
        .from('agent_artifacts')
        .insert({
          session_id: input.sessionId,
          artifact_type: input.artifact.type,
          title,
          payload,
          validation_status: validation.status,
          validation_errors: [...validation.errors, ...validation.warnings],
          source_refs: input.sources.map((source) => source.id),
          created_by_agent: true,
        })
    }
  } catch (error) {
    console.warn('[evaluation-profile-assistant] persistence skipped or failed', error)
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const formData = await request.formData()
    const message = text(formData.get('message'))
    const history = safeJson<AssistantHistoryItem[]>(formData.get('history'), [])
      .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
      .slice(-12)
    const sessionId = text(formData.get('session_id'), crypto.randomUUID())
    const knownSources = sanitizeKnownSources(safeJson<unknown>(formData.get('known_sources'), []))
    const taskState = safeJson<AssistantTaskState | null>(formData.get('task_state'), null)
    const surfaceContext = safeJson<AssistantSurfaceContext>(formData.get('surface_context'), {
      surface: 'profiles',
      entityType: 'profile',
      pageTitle: 'Evaluation profiles',
      availableActions: ['create_profile', 'edit_profile', 'create_rubric', 'create_judges'],
    })

    const fileCount = formData.getAll('files').filter((item): item is File => item instanceof File && item.size > 0).length
    const linkCount = safeJson<Array<{ url: string; name?: string }>>(formData.get('links'), []).length
    const exampleCount = safeJson<Array<{ name: string; fileUrl: string; contentType?: string }>>(formData.get('examples'), []).length

    if (!message && fileCount === 0 && linkCount === 0 && exampleCount === 0) {
      return NextResponse.json({ error: 'Message or material is required' }, { status: 400 })
    }

    const response = await withOpikTrace({
      project: 'trieval-scout',
      name: 'trieval_scout.api_request',
      threadId: sessionId,
      tags: ['trieval-scout', surfaceContext.surface || 'unknown'],
      input: {
        session_id: sessionId,
        message,
        history_count: history.length,
        known_source_count: knownSources.length,
        file_count: fileCount,
        link_count: linkCount,
        example_count: exampleCount,
        surface_context: surfaceContext,
        task_state: taskState,
      },
      metadata: {
        session_id: sessionId,
        surface: surfaceContext.surface || 'unknown',
        file_count: fileCount,
        link_count: linkCount,
        example_count: exampleCount,
      },
      output: (assistantResponse) => ({
        status: assistantResponse.status,
        approval_required: assistantResponse.approval_required,
        message_count: assistantResponse.messages.length,
        tool_event_count: assistantResponse.tool_events.length,
        source_count: assistantResponse.sources.length,
        artifact_type: assistantResponse.artifact?.type || null,
        proposed_action_count: assistantResponse.proposed_actions?.length || 0,
      }),
    }, async () => {
      const currentSources = await withOpikSpan({
        name: 'assistant.source_ingestion',
        type: 'tool',
        input: {
          file_count: fileCount,
          link_count: linkCount,
          example_count: exampleCount,
        },
        output: (collected) => ({
          source_count: collected.length,
          sources: collected.map((source) => ({
            id: source.id,
            kind: source.kind,
            name: source.name,
            summary: source.summary,
            risk_tags: source.risk_tags,
            text_excerpt_length: source.text_excerpt?.length || 0,
          })),
        }),
      }, () => collectSources(formData))
      const sources = mergeSourceSummaries([...knownSources, ...currentSources])
      const currentSourceIds = currentSources.map((source) => source.id)

      const assistantResponse = await runWorkspaceAssistant({
        sessionId,
        message: message || 'I attached material. Inspect it first and ask me what you need before drafting.',
        history,
        sources,
        currentSourceCount: currentSources.length,
        currentSourceIds,
        taskState,
        surfaceContext,
      })

      await withOpikSpan({
        name: 'assistant.persist_run',
        type: 'tool',
        input: {
          session_id: sessionId,
          assistant_message_count: assistantResponse.messages.length,
          tool_event_count: assistantResponse.tool_events.length,
          source_count: assistantResponse.sources.length,
          artifact_type: assistantResponse.artifact?.type || null,
        },
        output: () => ({ persisted: true }),
      }, () => persistAssistantRun({
        db: auth.supabase,
        ownerUserId: auth.user.id,
        sessionId,
        userMessage: message || '[attached material]',
        assistantMessages: assistantResponse.messages,
        toolEvents: assistantResponse.tool_events,
        sources: assistantResponse.sources,
        artifact: assistantResponse.artifact,
      }))

      return assistantResponse
    })

    return NextResponse.json(response)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Assistant run failed' },
      { status: 500 }
    )
  }
}
