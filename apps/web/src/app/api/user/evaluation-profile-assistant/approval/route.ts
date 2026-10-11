import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { withOpikTrace } from '@/lib/observability/opik'
import { ApprovalError, ensureOwnedAssistantSession } from '@/lib/assistant/approvals/persistence'

function text(value: unknown, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function uuid(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => ({}))
    const sessionId = uuid(body.session_id)
    const actionType = body.action_type === 'create_profile' ? 'create_profile' : null
    const approvalText = text(body.approval_text)
    const resultRef = text(body.result_ref) || null

    if (!sessionId) return NextResponse.json({ error: 'Session id is required' }, { status: 400 })
    if (!actionType) return NextResponse.json({ error: 'Unsupported approval action' }, { status: 400 })
    if (!approvalText) return NextResponse.json({ error: 'Approval text is required' }, { status: 400 })
    await ensureOwnedAssistantSession(auth.supabase, auth.user.id, sessionId, false)

    const approvalId = await withOpikTrace({
      project: 'trieval-scout',
      name: 'trieval_scout.hitl.approval',
      threadId: sessionId,
      tags: ['trieval-scout', 'hitl', 'approval'],
      input: {
        session_id: sessionId,
        action_type: actionType,
        approval_text: approvalText,
        result_ref: resultRef,
      },
      metadata: {
        session_id: sessionId,
        action_type: actionType,
        result_ref: resultRef,
      },
      output: (id) => ({ approval_id: id }),
    }, async () => {
      const { data, error } = await auth.supabase
        .from('agent_approvals')
        .insert({
          session_id: sessionId,
          action_type: actionType,
          approval_text: approvalText,
          approved_by_user_id: auth.user.id,
          result_ref: resultRef,
        })
        .select('approval_id')
        .single()

      if (error) throw new Error(error.message)
      return data.approval_id as string
    })

    return NextResponse.json({ approval_id: approvalId })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to record approval' },
      { status: error instanceof ApprovalError ? error.status : 500 }
    )
  }
}
