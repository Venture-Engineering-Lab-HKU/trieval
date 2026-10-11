import type { EvaluationMetric } from '@/lib/types'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import type { TeamWorkflowDraft } from './contracts'

export function teamWorkflowPayload(draft: TeamWorkflowDraft) {
  return {
    evaluation_mode_policy: draft.evaluationModePolicy,
    locked_evaluation_mode: draft.evaluationModePolicy === 'locked' ? draft.lockedEvaluationMode : null,
    submission_opens_at: draft.submissionOpensAt ? new Date(draft.submissionOpensAt).toISOString() : null,
    submission_closes_at: draft.submissionClosesAt ? new Date(draft.submissionClosesAt).toISOString() : null,
  }
}

export function teamProfilePayload(profileId: string) {
  return {
    evaluation_profile_id: profileId === SYSTEM_PROFILE_ID ? null : profileId,
    evaluation_metrics: null,
    evaluation_prompt_template: null,
    visual_analysis_prompt_template: null,
    guidance_prompt: null,
    active_rubric_group_id: null,
  }
}

// Preserve the existing first-error order and numeric save arithmetic. The UI
// status helper and the profile-editor validator have different contracts.
export function teamRubricSaveError(metrics: EvaluationMetric[]): string | null {
  const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0)
  if (Math.abs(totalWeight - 100) > 0.01) return 'Weights must sum to exactly 100%'
  if (metrics.length === 0) return 'At least 1 metric is required'
  if (metrics.length > 100) return 'Maximum 100 criteria allowed'
  return null
}

export function teamPromptSaveError(promptTemplate: string): string | null {
  return promptTemplate.includes('{{criteria_list}}') ? null : 'Evaluator instructions must include {{criteria_list}}'
}
