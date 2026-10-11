import type { EvaluationMetric } from '@/lib/types'

// Browser editor DTOs and draft values; not the server runtime/settings model.
export const SYSTEM_PROFILE_ID = 'venture-pitch-review'
export const NEW_PROFILE_ID = '__new_profile__'

export type EvaluationProfile = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  rubric_version_id?: string | null
  prompt_version_id?: string | null
  judge_selection: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  source_type: 'system' | 'custom'
  is_default: boolean
}

export type RubricVersion = {
  rubric_version_id: string
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejection_reasons?: string[]
}

export type PromptVersion = {
  prompt_version_id: string
  name: string
  description?: string | null
  prompt_template: string
  visual_prompt_template?: string | null
  guidance_prompt?: string | null
}

export type RawSystemJudge = {
  judge_id: string
  name?: string | null
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits?: unknown
}

export type RawCustomJudge = {
  custom_judge_id: string
  evaluation_profile_id?: string | null
  source_judge_id?: string | null
  name?: string | null
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits?: unknown
  authoring_mode?: 'form' | 'prompt' | string | null
  prompt_override?: string | null
  display_order?: number | null
}

export type ProfilesPayload = {
  profiles: EvaluationProfile[]
  rubrics: RubricVersion[]
  prompts: PromptVersion[]
  systemJudges: RawSystemJudge[]
  customJudges: RawCustomJudge[]
}

export type ProfileJudgeDraft = {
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

export type ProfileDraft = {
  profile_id: string | null
  source_type: 'system' | 'custom'
  name: string
  description: string
  purpose: string
  rubric_version_id: string | null
  prompt_version_id: string | null
  rubricName: string
  rubricDescription: string
  metrics: EvaluationMetric[]
  rejectionReasons: string
  promptName: string
  promptDescription: string
  promptTemplate: string
  visualPromptTemplate: string
  guidancePrompt: string
  judges: ProfileJudgeDraft[]
}

export type EditorTab = 'rubric' | 'instructions' | 'judges' | 'details'
