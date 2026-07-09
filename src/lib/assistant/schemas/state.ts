import { z } from 'zod'
import type {
  AssistantArtifact,
  AssistantHistoryItem,
  AssistantMessage,
  AssistantProposedAction,
  AssistantSourceSummary,
  AssistantSurfaceContext,
  AssistantTag,
  AssistantTaskState,
  AssistantToolEvent,
} from '@/lib/evaluation-profile-assistant/types'

export const workspaceCapabilitySchema = z.enum([
  'product.answer',
  'material.discuss',
  'workflow.recommend',
  'profile.create',
  'profile.edit',
  'rubric.create',
  'rubric.edit',
  'judges.create',
  'submission.configure',
  'report.explain',
])

export type WorkspaceCapability = z.infer<typeof workspaceCapabilitySchema>

export const turnKindSchema = z.enum([
  'answer',
  'material_discussion',
  'workflow_plan',
  'artifact_draft',
  'action_request',
])

export type TurnKind = z.infer<typeof turnKindSchema>

export const turnContractSchema = z.object({
  response_kind: turnKindSchema,
  requested_capabilities: z.array(workspaceCapabilitySchema).default(['product.answer']),
  should_take_action: z.boolean().default(false),
  needs_clarification: z.boolean().default(false),
  clarification_questions: z.array(z.string()).default([]),
  active_source_ids: z.array(z.string()).default([]),
  user_goal_summary: z.string().default(''),
  assistant_strategy: z.string().default(''),
  confidence: z.enum(['low', 'medium', 'high']).default('medium'),
})

export type TurnContract = z.infer<typeof turnContractSchema>

export const workingDecisionSchema = z.object({
  key: z.string(),
  value: z.string(),
  source: z.enum(['user', 'assistant', 'material', 'surface']).default('user'),
})

export type WorkingDecision = z.infer<typeof workingDecisionSchema>

export const workspaceSessionMemorySchema = z.object({
  active_topic: z.string().nullable().default(null),
  conversation_summary: z.string().default(''),
  active_source_ids: z.array(z.string()).default([]),
  confirmed_decisions: z.array(workingDecisionSchema).default([]),
  open_questions: z.array(z.string()).default([]),
  pending_action: z.string().nullable().default(null),
  last_user_goal: z.string().nullable().default(null),
})

export type WorkspaceSessionMemory = z.infer<typeof workspaceSessionMemorySchema>

export type WorkspaceAssistantInput = {
  sessionId: string
  message: string
  history: AssistantHistoryItem[]
  sources: AssistantSourceSummary[]
  currentSourceCount?: number
  currentSourceIds?: string[]
  surfaceContext?: AssistantSurfaceContext
  taskState?: AssistantTaskState | null
}

export type WorkspaceAssistantState = WorkspaceAssistantInput & {
  memory: WorkspaceSessionMemory
  contract: TurnContract | null
  messages: AssistantMessage[]
  toolEvents: AssistantToolEvent[]
  artifact: AssistantArtifact | null
  proposedActions: AssistantProposedAction[]
  status: AssistantTag
  approvalRequired: boolean
  nextTaskState: AssistantTaskState | null
}

export function emptyWorkspaceMemory(): WorkspaceSessionMemory {
  return {
    active_topic: null,
    conversation_summary: '',
    active_source_ids: [],
    confirmed_decisions: [],
    open_questions: [],
    pending_action: null,
    last_user_goal: null,
  }
}

export function normalizeTurnContract(value: unknown): TurnContract {
  const parsed = turnContractSchema.safeParse(value)
  if (parsed.success) return parsed.data

  return {
    response_kind: 'answer',
    requested_capabilities: ['product.answer'],
    should_take_action: false,
    needs_clarification: false,
    clarification_questions: [],
    active_source_ids: [],
    user_goal_summary: '',
    assistant_strategy: 'Fallback contract because model output did not match schema.',
    confidence: 'low',
  }
}
