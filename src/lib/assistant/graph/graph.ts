import { END, MemorySaver, START, StateGraph } from '@langchain/langgraph'
import { draftProfile, shouldDraftProfile } from '@/lib/assistant/domains/profiles/subgraph'
import { WorkspaceAssistantAnnotation, type WorkspaceGraphState } from '@/lib/assistant/graph/state'
import { loadContext } from '@/lib/assistant/nodes/context-loader'
import { respondToTurn } from '@/lib/assistant/nodes/responder'
import { routeTurn } from '@/lib/assistant/nodes/turn-router'
import { withOpikSpan } from '@/lib/observability/opik'

function nextNode(state: WorkspaceGraphState) {
  return shouldDraftProfile(state) ? 'draft_profile' : 'respond'
}

function tracedNode(
  name: string,
  node: (state: WorkspaceGraphState) => Promise<Partial<WorkspaceGraphState>>
) {
  return (state: WorkspaceGraphState) =>
    withOpikSpan({
      name: `assistant.node.${name}`,
      type: 'tool',
      input: {
        message: state.message,
        surface: state.surfaceContext?.surface || 'unknown',
        contract: state.contract,
        memory: state.memory,
        source_count: state.sources.length,
        active_source_ids: state.memory.active_source_ids,
      },
      metadata: {
        node_name: name,
        surface: state.surfaceContext?.surface || 'unknown',
        source_count: state.sources.length,
      },
      output: (result) => ({
        status: result.status,
        approval_required: result.approvalRequired,
        message_count: result.messages?.length || 0,
        tool_event_count: result.toolEvents?.length || 0,
        artifact_type: result.artifact?.type || null,
        proposed_action_count: result.proposedActions?.length || 0,
        contract: result.contract || null,
      }),
    }, () => node(state))
}

export function createWorkspaceAssistantGraph() {
  return new StateGraph(WorkspaceAssistantAnnotation)
    .addNode('load_context', tracedNode('load_context', loadContext))
    .addNode('route_turn', tracedNode('route_turn', routeTurn))
    .addNode('respond', tracedNode('respond', respondToTurn))
    .addNode('draft_profile', tracedNode('draft_profile', draftProfile))
    .addEdge(START, 'load_context')
    .addEdge('load_context', 'route_turn')
    .addConditionalEdges('route_turn', nextNode)
    .addEdge('respond', END)
    .addEdge('draft_profile', END)
    .compile({
      checkpointer: new MemorySaver(),
    })
}

let graph: ReturnType<typeof createWorkspaceAssistantGraph> | null = null

export function getWorkspaceAssistantGraph() {
  if (!graph) {
    graph = createWorkspaceAssistantGraph()
  }
  return graph
}
