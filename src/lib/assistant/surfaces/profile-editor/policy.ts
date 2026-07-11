import type { ToolName } from '@/lib/assistant/runtime/state'

export const profileEditorAllowedTools: ToolName[] = [
  'read_profile',
  'update_profile_details',
  'update_rubric',
  'update_evaluator_prompt',
  'update_judges',
  'validate_profile',
]

export const profileEditorImmediateTools: ToolName[] = [
  'read_profile',
  'update_profile_details',
  'validate_profile',
]

export const profileEditorApprovalGatedTools: ToolName[] = [
  'update_rubric',
  'update_evaluator_prompt',
  'update_judges',
]
