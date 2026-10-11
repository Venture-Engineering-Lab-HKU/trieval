export type SystemSettingsTab = 'rubric' | 'judges' | 'prompts' | 'guidance'

export type SystemJudgePoolRow = {
  judge_id: string
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  status?: 'active' | 'archived'
  is_default_pool?: boolean
  display_order?: number | null
  persona_type?: string | null
}
