import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type { EvaluationProfile } from '@/lib/profiles/editor-contracts'

export type TeamSettingsTab = 'workflow' | 'rubric' | 'prompt'

export type TeamSettingsCohort = {
  cohort_id: string
  name: string
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | string | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | string | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

export type RubricCopySource = {
  cohort_id: string
  name: string
}

export type InstructionSection = 'evaluator' | 'guidance'

export type EvaluationProfileOption = Omit<EvaluationProfile, 'is_default'>

export type TeamSettingsPanelProps = {
  cohort: TeamSettingsCohort | null
  onCohortUpdate?: (cohort: TeamSettingsCohort) => void
  activeTab?: TeamSettingsTab
  onActiveTabChange?: (tab: TeamSettingsTab) => void
  hideTabs?: boolean
}

export type TeamEvaluationSettings = {
  _source?: 'cohort' | 'system'
  evaluation_metrics?: EvaluationMetric[] | null
  evaluation_prompt_template?: string | null
  guidance_prompt?: string | null
  evaluation_profile_id?: string | null
  active_rubric_group_id?: string | null
}

export type TeamSettingsResponse = { settings?: TeamEvaluationSettings; rubricGroups?: RubricGroup[] }
export type TeamSettingsPatch = {
  evaluation_profile_id?: string | null
  evaluation_metrics?: EvaluationMetric[] | null
  evaluation_prompt_template?: string | null
  visual_analysis_prompt_template?: string | null
  guidance_prompt?: string | null
  active_rubric_group_id?: string | null
}

export type TeamWorkflowDraft = {
  evaluationModePolicy: 'entrepreneur_choice' | 'locked'
  lockedEvaluationMode: 'ai' | 'human' | 'hybrid'
  submissionOpensAt: string
  submissionClosesAt: string
}

export type RubricGroupInput = {
  name: string
  description: string
  metrics: EvaluationMetric[]
  rejection_reasons: string[]
}
