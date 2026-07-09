import { getWorkspaceAssistantGraph } from '@/lib/assistant/graph/graph'
import { emptyWorkspaceMemory, type WorkspaceAssistantInput, type WorkspaceAssistantState } from '@/lib/assistant/schemas/state'
import type { AssistantRunResponse } from '@/lib/evaluation-profile-assistant/types'
import { withOpikTrace } from '@/lib/observability/opik'

function initialState(input: WorkspaceAssistantInput): WorkspaceAssistantState {
  return {
    ...input,
    currentSourceCount: input.currentSourceCount || 0,
    currentSourceIds: input.currentSourceIds || [],
    memory: emptyWorkspaceMemory(),
    contract: null,
    messages: [],
    toolEvents: [],
    artifact: null,
    proposedActions: [],
    status: 'Needs goal',
    approvalRequired: false,
    nextTaskState: input.taskState || null,
  }
}

export async function runWorkspaceAssistant(input: WorkspaceAssistantInput): Promise<AssistantRunResponse> {
  return withOpikTrace({
    project: 'trieval-scout',
    name: 'trieval_scout.turn',
    threadId: input.sessionId,
    tags: ['trieval-scout', input.surfaceContext?.surface || 'unknown'],
    input: {
      session_id: input.sessionId,
      message: input.message,
      history_count: input.history.length,
      source_count: input.sources.length,
      current_source_ids: input.currentSourceIds || [],
      surface: input.surfaceContext,
      task_state: input.taskState,
    },
    metadata: {
      session_id: input.sessionId,
      surface: input.surfaceContext?.surface || 'unknown',
      entity_type: input.surfaceContext?.entityType || null,
      entity_id: input.surfaceContext?.entityId || null,
      current_source_count: input.currentSourceCount || 0,
      source_count: input.sources.length,
    },
    output: (response) => ({
      status: response.status,
      approval_required: response.approval_required,
      message_count: response.messages.length,
      tool_event_count: response.tool_events.length,
      artifact_type: response.artifact?.type || null,
      proposed_action_count: response.proposed_actions?.length || 0,
      task_mode: response.task_state?.mode || null,
      readiness: response.task_state?.readiness || null,
    }),
  }, async () => {
    const graph = getWorkspaceAssistantGraph()
    const result = await graph.invoke(initialState(input), {
      configurable: {
        thread_id: input.sessionId,
      },
    })

    return {
      session_id: input.sessionId,
      messages: result.messages || [],
      tool_events: result.toolEvents || [],
      sources: input.sources,
      artifact: result.artifact || null,
      status: result.status || 'Needs goal',
      approval_required: Boolean(result.approvalRequired),
      task_state: result.nextTaskState || undefined,
      proposed_actions: result.proposedActions || [],
    }
  })
}
