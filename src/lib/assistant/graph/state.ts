import { Annotation } from '@langchain/langgraph'
import type { WorkspaceAssistantState } from '@/lib/assistant/schemas/state'
import { emptyWorkspaceMemory } from '@/lib/assistant/schemas/state'

export const WorkspaceAssistantAnnotation = Annotation.Root({
  sessionId: Annotation<WorkspaceAssistantState['sessionId']>,
  message: Annotation<WorkspaceAssistantState['message']>,
  history: Annotation<WorkspaceAssistantState['history']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  sources: Annotation<WorkspaceAssistantState['sources']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  currentSourceCount: Annotation<WorkspaceAssistantState['currentSourceCount']>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  currentSourceIds: Annotation<WorkspaceAssistantState['currentSourceIds']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  surfaceContext: Annotation<WorkspaceAssistantState['surfaceContext']>({
    reducer: (_left, right) => right,
    default: () => undefined,
  }),
  taskState: Annotation<WorkspaceAssistantState['taskState']>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  memory: Annotation<WorkspaceAssistantState['memory']>({
    reducer: (_left, right) => right,
    default: emptyWorkspaceMemory,
  }),
  contract: Annotation<WorkspaceAssistantState['contract']>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  messages: Annotation<WorkspaceAssistantState['messages']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  toolEvents: Annotation<WorkspaceAssistantState['toolEvents']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  artifact: Annotation<WorkspaceAssistantState['artifact']>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  proposedActions: Annotation<WorkspaceAssistantState['proposedActions']>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  status: Annotation<WorkspaceAssistantState['status']>({
    reducer: (_left, right) => right,
    default: () => 'Needs goal',
  }),
  approvalRequired: Annotation<WorkspaceAssistantState['approvalRequired']>({
    reducer: (_left, right) => right,
    default: () => false,
  }),
  nextTaskState: Annotation<WorkspaceAssistantState['nextTaskState']>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
})

export type WorkspaceGraphState = typeof WorkspaceAssistantAnnotation.State
