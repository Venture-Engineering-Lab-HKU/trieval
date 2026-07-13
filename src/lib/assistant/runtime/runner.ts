import { runProfileEditorAgent } from '@/lib/assistant/surfaces/profile-editor/agent'
import { runDashboardAgent } from '@/lib/assistant/surfaces/dashboard/agent'
import type { RunInput, RunResponse } from '@/lib/assistant/runtime/state'
import { withOpikTrace } from '@/lib/observability/opik'

export async function runAssistant(input: RunInput): Promise<RunResponse> {
  return withOpikTrace({
    project: 'trieval-scout',
    name: 'trieval_scout.turn',
    threadId: input.sessionId,
    tags: ['trieval-scout', input.surfaceContext.surface],
    input: {
      session_id: input.sessionId,
      message: input.message,
      history_count: input.history.length,
      source_count: input.sources.length,
      surface: input.surfaceContext.surface,
      mode: input.surfaceContext.mode,
      approval_decision: input.approvalDecision?.decision || null,
    },
    metadata: {
      architecture: 'surface-scoped-tool-agent-with-approval-gates',
      surface: input.surfaceContext.surface,
      mode: input.surfaceContext.mode || null,
      allowed_tools: input.surfaceContext.allowedTools || [],
    },
    output: (response) => ({
      status: response.status,
      approval_required: response.approval_required,
      approval_count: response.approval_requests.length,
      applied_tool: response.applied_tool || null,
      tool_events: response.tool_events.map((event) => ({
        name: event.name,
        status: event.status,
      })),
    }),
  }, async () => {
    if (input.surfaceContext.surface === 'profile-editor') {
      return runProfileEditorAgent(input)
    }

    if (input.surfaceContext.surface === 'dashboard') {
      return runDashboardAgent(input)
    }

    return {
      session_id: input.sessionId,
      messages: [{
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Scout is not connected to this surface yet.',
        tags: ['Blocked'],
      }],
      tool_events: [],
      sources: input.sources,
      status: 'Blocked',
      approval_required: false,
      approval_requests: [],
      applied_patch: null,
      applied_tool: null,
    }
  })
}
