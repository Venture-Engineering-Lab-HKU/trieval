import type { EvaluationMetric } from '@/lib/types'

export type Role = 'user' | 'assistant'

export type MessageTag =
  | 'Discussing'
  | 'Needs approval'
  | 'Applied'
  | 'Blocked'
  | 'Review required'

export type Attachment = {
  id: string
  name: string
  kind: 'pdf' | 'image' | 'video' | 'url' | 'example'
}

export type SourceSummary = {
  id: string
  kind: Attachment['kind']
  name: string
  summary: string
  text_excerpt?: string
  risk_tags: string[]
}

export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'approval'; request: ApprovalRequest }

export type Message = {
  id: string
  role: Role
  content: string
  parts?: MessagePart[]
  created_at?: string
  tags?: MessageTag[]
  attachments?: Attachment[]
}

export type HistoryItem = Pick<Message, 'role' | 'content'>

export type ToolName =
  | 'read_profile'
  | 'update_profile_details'
  | 'add_rubric_metric'
  | 'update_rubric'
  | 'update_evaluator_prompt'
  | 'add_judge'
  | 'update_judges'
  | 'validate_profile'

export type ToolCall = {
  id: string
  name: ToolName
  arguments: Record<string, unknown>
}

export type ToolEvent = {
  id: string
  name: string
  label: string
  status: 'completed' | 'failed' | 'interrupted'
  detail?: string
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'edited'

export type ApprovalRequest = {
  id: string
  toolCall: ToolCall
  title: string
  summary: string
  status: ApprovalStatus
  createdAt: string
}

export type ApprovalDecision = {
  requestId: string
  decision: 'approve' | 'reject'
  request: ApprovalRequest
}

export type SurfaceContext = {
  surface: 'profile-editor' | 'dashboard' | 'team-judges' | 'unknown'
  mode?: 'create_profile' | 'edit_profile' | 'help'
  entityId?: string | null
  entityName?: string | null
  visibleState?: Record<string, unknown>
  allowedTools?: ToolName[]
  pendingApprovals?: ApprovalRequest[]
}

export type ProfilePatch = {
  name?: string
  description?: string
  purpose?: string
  rubricName?: string
  rubricDescription?: string
  metrics?: EvaluationMetric[]
  rejectionReasons?: string
  promptName?: string
  promptDescription?: string
  promptTemplate?: string
  visualPromptTemplate?: string
  guidancePrompt?: string
  judges?: ProfileJudge[]
}

export type ProfileJudge = {
  custom_judge_id?: string | null
  source_judge_id?: string | null
  name: string
  role_label: string
  title: string
  firm: string
  expertise: string
  years_in_vc: string
  investment_strategy: string
  personality: string
  strictness: string
  risk_tolerance: string
  experience_level: string
  industry_focus: string
  authoring_mode: 'form' | 'prompt'
  prompt_override: string
}

export type RunInput = {
  sessionId: string
  message: string
  history: HistoryItem[]
  sources: SourceSummary[]
  currentSourceIds?: string[]
  surfaceContext: SurfaceContext
  approvalDecision?: ApprovalDecision | null
}

export type RunResponse = {
  session_id: string
  messages: Message[]
  tool_events: ToolEvent[]
  sources: SourceSummary[]
  status: MessageTag
  approval_required: boolean
  approval_requests: ApprovalRequest[]
  applied_patch?: ProfilePatch | null
  applied_tool?: ToolName | null
}

export function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`
}

export function now() {
  return new Date().toISOString()
}
