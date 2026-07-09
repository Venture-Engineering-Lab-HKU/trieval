import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { runProductAssistantWorkflow } from '@/lib/product-assistant/workflow'
import type {
  AssistantHistoryItem,
  AssistantSourceSummary,
  AssistantSurfaceContext,
  AssistantTaskState,
} from '@/lib/evaluation-profile-assistant/types'

type ProductAssistantBody = {
  session_id?: string
  message?: string
  history?: AssistantHistoryItem[]
  sources?: AssistantSourceSummary[]
  task_state?: AssistantTaskState | null
  surface_context?: AssistantSurfaceContext
}

function cleanHistory(value: unknown): AssistantHistoryItem[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is AssistantHistoryItem =>
      item &&
      typeof item === 'object' &&
      ((item as AssistantHistoryItem).role === 'user' || (item as AssistantHistoryItem).role === 'assistant') &&
      typeof (item as AssistantHistoryItem).content === 'string'
    )
    .slice(-24)
}

function cleanSources(value: unknown): AssistantSourceSummary[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is AssistantSourceSummary =>
      item &&
      typeof item === 'object' &&
      typeof (item as AssistantSourceSummary).id === 'string' &&
      typeof (item as AssistantSourceSummary).name === 'string' &&
      typeof (item as AssistantSourceSummary).summary === 'string'
    )
    .slice(0, 16)
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => ({} as ProductAssistantBody))
    const message = typeof body.message === 'string' ? body.message.trim() : ''

    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 })
    }

    const response = await runProductAssistantWorkflow({
      sessionId: typeof body.session_id === 'string' && body.session_id ? body.session_id : crypto.randomUUID(),
      message,
      history: cleanHistory(body.history),
      sources: cleanSources(body.sources),
      currentSourceCount: 0,
      taskState: body.task_state || null,
      surfaceContext: body.surface_context || { surface: 'dashboard' },
    })

    return NextResponse.json(response)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Assistant run failed' },
      { status: 500 }
    )
  }
}

