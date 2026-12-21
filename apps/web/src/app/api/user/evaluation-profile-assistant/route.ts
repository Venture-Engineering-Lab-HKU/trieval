import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'
import { runAssistant } from '@/lib/assistant/runtime/runner'
import { ApprovalError, assistantSessionId } from '@/lib/assistant/approvals/persistence'
import { createAssistantApprovalStore } from '@/lib/assistant/approvals/persistence-store'
import { detectPromptInjectionSignals } from '@/lib/evaluation-agent/prompt-security'
import { withOpikSpan, withOpikTrace } from '@/lib/observability/opik'
import type {
  ApprovalDecision,
  HistoryItem,
  Message,
  SourceSummary,
  SurfaceContext,
  ToolEvent,
} from '@/lib/assistant/runtime/state'

const MAX_PDF_TEXT_CHARS = 12000
const SOURCE_KINDS = new Set(['pdf', 'image', 'video', 'url', 'example'])
const RISK_TAGS = new Set([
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

function sanitizeKnownSources(value: unknown): SourceSummary[] {
  if (!Array.isArray(value)) return []

  return value
    .slice(0, 12)
    .map((item): SourceSummary | null => {
      if (!item || typeof item !== 'object') return null
      const candidate = item as Record<string, unknown>
      const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
      const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
      const summary = typeof candidate.summary === 'string' ? candidate.summary.trim() : ''
      const kind = typeof candidate.kind === 'string' && SOURCE_KINDS.has(candidate.kind)
        ? candidate.kind as SourceSummary['kind']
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
          ? candidate.risk_tags.filter((tag): tag is string => typeof tag === 'string' && RISK_TAGS.has(tag))
          : [],
      }
    })
    .filter((source): source is SourceSummary => Boolean(source))
}

function mergeSourceSummaries(sources: SourceSummary[]) {
  const byId = new Map<string, SourceSummary>()
  for (const source of sources) {
    byId.set(source.id, source)
  }
  return Array.from(byId.values())
}

async function summarizePdf(file: File): Promise<SourceSummary> {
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

async function summarizeFile(file: File): Promise<SourceSummary> {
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

async function collectSources(formData: FormData): Promise<SourceSummary[]> {
  const files = formData
    .getAll('files')
    .filter((item): item is File => item instanceof File && item.size > 0)

  const links = safeJson<Array<{ url: string; name?: string }>>(formData.get('links'), [])
  const examples = safeJson<Array<{ name: string; fileUrl: string; contentType?: string }>>(formData.get('examples'), [])
  const fileSources = await Promise.all(files.map(summarizeFile))
  const linkSources: SourceSummary[] = links
    .filter((item) => typeof item.url === 'string' && item.url.trim())
    .map((item) => ({
      id: sourceId(),
      kind: 'url',
      name: item.name || item.url,
      summary: `Link attached: ${item.url}`,
      text_excerpt: item.url,
      risk_tags: [],
    }))
  const exampleSources: SourceSummary[] = examples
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
  ledgerDb: SupabaseClient | null
  ownerUserId: string
  sessionId: string
  userMessage: string
  assistantMessages: Message[]
  toolEvents: ToolEvent[]
  sources: SourceSummary[]
}) {
  try {
    const { error: messageError } = await input.db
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
    if (messageError) throw new Error('Unable to persist assistant messages')

    if (input.sources.length) {
      const { error: sourceError } = await input.db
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
      if (sourceError) throw new Error('Unable to persist assistant sources')
    }

    if (input.toolEvents.length) {
      if (!input.ledgerDb) throw new Error('Server tool-call ledger is not configured')
      const { error: toolError } = await input.ledgerDb
        .from('agent_tool_calls')
        .insert(input.toolEvents.map((event) => ({
          session_id: input.sessionId,
          tool_name: event.name,
          result_status: event.status === 'interrupted' ? 'pending' : event.status,
          arguments_summary: event.detail || event.label,
        })))
      if (toolError) throw new Error('Unable to persist assistant tool events')
    }
    return true
  } catch (error) {
    console.warn('[evaluation-profile-assistant] persistence skipped or failed', error)
    return false
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  if ('response' in auth) return auth.response

  try {
    const formData = await request.formData()
    const message = text(formData.get('message'))
    const rawHistory = safeJson<unknown>(formData.get('history'), [])
    if (!Array.isArray(rawHistory)) return NextResponse.json({ error: 'History must be an array' }, { status: 400 })
    const history = (rawHistory as HistoryItem[])
      .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
      .slice(-12)
    const sessionId = assistantSessionId(formData.get('session_id'))
    if (!sessionId) return NextResponse.json({ error: 'Valid session id is required' }, { status: 400 })
    const knownSources = sanitizeKnownSources(safeJson<unknown>(formData.get('known_sources'), []))
    const rawDecision = safeJson<unknown>(formData.get('approval_decision'), null)
    const surfaceContext = safeJson<SurfaceContext>(formData.get('surface_context'), {
      surface: 'profile-editor',
    })
    if (!surfaceContext || (surfaceContext.surface !== 'profile-editor' && surfaceContext.surface !== 'team-judges')) {
      return NextResponse.json({ error: 'Unsupported assistant surface' }, { status: 400 })
    }
    if (formData.has('approval_decision') && !rawDecision) return NextResponse.json({ error: 'Invalid approval decision' }, { status: 400 })

    const fileCount = formData.getAll('files').filter((item): item is File => item instanceof File && item.size > 0).length
    const links = safeJson<unknown>(formData.get('links'), [])
    const examples = safeJson<unknown>(formData.get('examples'), [])
    if (!Array.isArray(links) || !Array.isArray(examples)) return NextResponse.json({ error: 'Attached links and examples must be arrays' }, { status: 400 })
    const linkCount = links.length
    const exampleCount = examples.length

    if (!message && fileCount === 0 && linkCount === 0 && exampleCount === 0 && !rawDecision) {
      return NextResponse.json({ error: 'Message or material is required' }, { status: 400 })
    }

    if (rawDecision && (fileCount || linkCount || exampleCount)) return NextResponse.json({ error: 'Approve the existing proposal separately from new attachments' }, { status: 400 })
    const ledgerDb = createServiceRoleClient()
    const approvalStore = await createAssistantApprovalStore(auth.supabase, ledgerDb, auth.user.id)
    await approvalStore.ensureSession(sessionId, !rawDecision)
    const approvalDecision: ApprovalDecision | null = rawDecision
      ? await approvalStore.claim(sessionId, surfaceContext, rawDecision) : null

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
        approval_decision: approvalDecision?.decision || null,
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
        approval_count: assistantResponse.approval_requests.length,
        applied_tool: assistantResponse.applied_tool || null,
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

      const assistantResponse = await runAssistant({
        sessionId,
        message: message || (approvalDecision ? `[approval:${approvalDecision.decision}]` : 'I attached material. Inspect it first and ask me what you need before drafting.'),
        history,
        sources,
        currentSourceIds: currentSources.map((source) => source.id),
        surfaceContext,
        approvalDecision,
      })

      if (approvalDecision) {
        await approvalStore.finish(sessionId, approvalDecision, assistantResponse.status === 'Applied')
      } else if (assistantResponse.approval_requests.some(request => request.status === 'pending')) {
        await approvalStore.persistPending(sessionId, surfaceContext, assistantResponse.approval_requests.filter(request => request.status === 'pending'))
      }

      await withOpikSpan({
        name: 'assistant.persist_run',
        type: 'tool',
        input: {
          session_id: sessionId,
          assistant_message_count: assistantResponse.messages.length,
          tool_event_count: assistantResponse.tool_events.length,
          source_count: assistantResponse.sources.length,
          approval_count: assistantResponse.approval_requests.length,
        },
        output: (persisted) => ({ persisted }),
      }, async () => {
        if (approvalStore.recordRun) {
          try {
            await approvalStore.recordRun(sessionId, {
              userMessage: message || (approvalDecision ? `[approval:${approvalDecision.decision}]` : '[attached material]'),
              assistantMessages: assistantResponse.messages,
              toolEvents: assistantResponse.tool_events,
              sources: assistantResponse.sources,
            })
            return true
          } catch {
            console.warn('[evaluation-profile-assistant] optional conversation audit could not be saved')
            return false
          }
        }
        return persistAssistantRun({
          db: auth.supabase,
          ledgerDb,
          ownerUserId: auth.user.id,
          sessionId,
          userMessage: message || (approvalDecision ? `[approval:${approvalDecision.decision}]` : '[attached material]'),
          assistantMessages: assistantResponse.messages,
          toolEvents: assistantResponse.tool_events,
          sources: assistantResponse.sources,
        })
      })

      return assistantResponse
    })

    return NextResponse.json(response)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Assistant run failed' },
      { status: error instanceof ApprovalError ? error.status : 500 }
    )
  }
}
