import type { RunInput, RunResponse } from '@/lib/assistant/runtime/state'

export function traceMetadata(input: RunInput) {
  return {
    architecture: 'surface-scoped-tool-agent-with-approval-gates',
    surface: input.surfaceContext.surface,
    mode: input.surfaceContext.mode || null,
    allowed_tools: input.surfaceContext.allowedTools || [],
    pending_approval_count: input.surfaceContext.pendingApprovals?.length || 0,
  }
}

export function traceOutput(response: RunResponse) {
  return {
    status: response.status,
    approval_required: response.approval_required,
    approval_count: response.approval_requests.length,
    applied_tool: response.applied_tool || null,
    tool_events: response.tool_events.map((event) => ({
      name: event.name,
      status: event.status,
    })),
  }
}
