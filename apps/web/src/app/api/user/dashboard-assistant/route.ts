import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { runAssistant } from '@/lib/assistant/runtime/runner'
import type { HistoryItem, SurfaceContext } from '@/lib/assistant/runtime/state'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function historyItems(value: unknown): HistoryItem[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is HistoryItem => {
      if (!item || typeof item !== 'object') return false
      const role = (item as HistoryItem).role
      return role === 'user' || role === 'assistant'
    })
    .filter((item) => typeof item.content === 'string')
    .map((item) => ({ role: item.role, content: item.content.slice(0, 2000) }))
    .slice(-12)
}

function dashboardSurfaceContext(value: unknown): SurfaceContext {
  const candidate = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const visibleState = candidate.visibleState && typeof candidate.visibleState === 'object'
    ? candidate.visibleState as Record<string, unknown>
    : {}

  return {
    surface: 'dashboard',
    mode: 'help',
    visibleState,
    allowedTools: [],
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => ({}))
    const message = text(body.message)
    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 })
    }

    const response = await runAssistant({
      sessionId: text(body.session_id) || crypto.randomUUID(),
      message,
      history: historyItems(body.history),
      sources: [],
      surfaceContext: dashboardSurfaceContext(body.surface_context),
      approvalDecision: null,
    })

    return NextResponse.json(response)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Dashboard assistant failed' },
      { status: 500 }
    )
  }
}
