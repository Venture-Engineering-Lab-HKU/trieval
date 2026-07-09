import type { EvaluationMetric } from '@/lib/types'

export type AssistantRole = 'user' | 'assistant'

export type AssistantMessage = {
  id: string
  role: AssistantRole
  content: string
  created_at?: string
  tags?: AssistantTag[]
  attachments?: AssistantMessageAttachment[]
}

export type AssistantMessageAttachment = {
  id: string
  name: string
  kind: 'pdf' | 'image' | 'video' | 'url' | 'example'
}

export type AssistantTag =
  | 'Needs goal'
  | 'Asking questions'
  | 'Analyzing material'
  | 'Drafting'
  | 'Draft ready'
  | 'Needs approval'
  | 'Applied'
  | 'Blocked'
  | 'Review required'

export type AssistantSurface =
  | 'dashboard'
  | 'profiles'
  | 'team_settings'
  | 'submissions'
  | 'reviews'
  | 'reports'
  | 'unknown'

export type AssistantMode =
  | 'help'
  | 'create_profile'
  | 'edit_profile'
  | 'create_rubric'
  | 'edit_rubric'
  | 'create_judges'
  | 'submission_setup'
  | 'report_explanation'

export type AssistantEntityType =
  | 'profile'
  | 'team'
  | 'submission'
  | 'review'
  | 'report'

export type AssistantSurfaceContext = {
  surface: AssistantSurface
  userRole?: string | null
  entityType?: AssistantEntityType | null
  entityId?: string | null
  entityName?: string | null
  pageTitle?: string | null
  availableActions?: string[]
  visibleState?: Record<string, unknown>
}

export type AssistantWorkingBrief = {
  goal?: string
  materialType?: string
  materialSummary?: string
  criteria: string[]
  excludedCriteria: string[]
  judgeCount?: number | null
  judgeLenses: string[]
  scoringStyle?: string
  assumptions: string[]
  unresolvedQuestions: string[]
}

export type AssistantTaskState = {
  surface: AssistantSurface
  mode: AssistantMode
  targetEntityId?: string | null
  targetEntityType?: AssistantEntityType | null
  workingBrief: AssistantWorkingBrief
  readiness: 'collecting' | 'discussing' | 'ready_to_draft' | 'drafted'
  updatedAt: string
}

export type AssistantProposedAction = {
  id: string
  type: 'create' | 'update' | 'explain' | 'recommend'
  target: string
  label: string
  summary: string
  payload?: unknown
  requiresApproval: boolean
}

export type ArtifactType = 'profile_draft' | 'extraction_draft'

export type SourceTag =
  | 'From user message'
  | 'From uploaded material'
  | 'From existing profile'
  | 'From default profile'

export type RiskTag =
  | 'Low confidence'
  | 'Missing purpose'
  | 'Unsupported file'
  | 'Prompt injection found'
  | 'Approval required'
  | 'Review required'

export type AssistantToolEvent = {
  id: string
  name: string
  label: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  detail?: string
}

export type AssistantSourceSummary = {
  id: string
  kind: 'pdf' | 'image' | 'video' | 'url' | 'example'
  name: string
  summary: string
  text_excerpt?: string
  risk_tags: RiskTag[]
}

export type AssistantJudgeDraft = {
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

export type AssistantProfileDraft = {
  artifact_id?: string | null
  name: string
  description: string
  purpose: string
  rubricName: string
  rubricDescription: string
  metrics: EvaluationMetric[]
  rejectionReasons: string
  promptName: string
  promptDescription: string
  promptTemplate: string
  visualPromptTemplate: string
  guidancePrompt: string
  judges: AssistantJudgeDraft[]
  source_summary: string
  confidence: 'low' | 'medium' | 'high'
  source_tags: SourceTag[]
  risk_tags: RiskTag[]
}

export type AssistantExtractionDraft = {
  artifact_id?: string | null
  name: string
  purpose: string
  fields_to_extract: string[]
  counts_to_compute: string[]
  evidence_format: string
  output_table_columns: string[]
  requires_human_review: boolean
  source_summary: string
  source_tags: SourceTag[]
  risk_tags: RiskTag[]
}

export type AssistantValidationResult = {
  status: 'valid' | 'invalid' | 'needs_review'
  errors: string[]
  warnings: string[]
}

export type AssistantArtifact =
  | {
      type: 'profile_draft'
      profile: AssistantProfileDraft
      validation: AssistantValidationResult
    }
  | {
      type: 'extraction_draft'
      extraction: AssistantExtractionDraft
      validation: AssistantValidationResult
    }

export type AssistantRunResponse = {
  session_id: string
  messages: AssistantMessage[]
  tool_events: AssistantToolEvent[]
  sources: AssistantSourceSummary[]
  artifact: AssistantArtifact | null
  status: AssistantTag
  approval_required: boolean
  task_state?: AssistantTaskState
  proposed_actions?: AssistantProposedAction[]
}

export type AssistantHistoryItem = Pick<AssistantMessage, 'role' | 'content'>
