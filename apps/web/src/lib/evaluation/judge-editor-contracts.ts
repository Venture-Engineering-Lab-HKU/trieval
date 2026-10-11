import type { ComparisonTrack } from '@/lib/workspace/comparison-track'
import type { JudgeAuthoringMode } from '@/lib/types'

export type JudgeEditorState = {
  judge_id: string
  name: string
  role_label: string
  title: string
  firm: string
  expertise: string
  personality: string
  investment_strategy: string
  years_in_vc: string
  age: string
  gender: string
  education: string
  comparison_tracks: ComparisonTrack[]
  strictness: string
  risk_tolerance: string
  experience_level: string
  industry_focus: string
  status: 'active' | 'archived'
  is_default_pool: boolean
  display_order: string
  persona_type: 'synthetic' | 'imported' | 'legacy'
  authoring_mode: JudgeAuthoringMode
  prompt_override: string
  form_notes: string
}

export type JudgeSaveMode = 'create' | 'edit'

export type JudgeEditorUpdater = <K extends keyof JudgeEditorState>(key: K, value: JudgeEditorState[K]) => void

export type JudgeLibraryStats = {
  total: number
  promptModeCount: number
  formModeCount: number
  defaultPoolCount: number
  legacyCount: number
  trackCount: number
  avgWorkload: number
}
