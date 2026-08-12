import type { Profile } from '@/lib/auth'

export interface Team {
  team_id: string
  team_name: string
  track?: string
  created_at: string
}

export type ComparisonTrack = 'AI' | 'Med' | 'Others'
export type JudgeAssignmentMode = 'fixed' | 'flexible' | 'all'
export type JudgeAuthoringMode = 'form' | 'prompt'
export type DeckContentType = 'pdf' | 'image' | 'video'
export type DeckSourceType = 'upload' | 'external_url'
export type VideoAnalysisStatus = 'queued' | 'processing' | 'completed' | 'failed'
export type VideoProvider = 'youtube' | 'loom' | 'vimeo' | 'direct' | 'generic'

export interface Deck {
  deck_id: string
  team_id: string
  comparison_group_id?: string | null
  branch_name?: string
  branch_notes?: string | null
  branch_order?: number
  branch_created_from_deck_id?: string | null
  version: 'before' | 'after'
  content_type?: DeckContentType
  source_type?: DeckSourceType
  file_url: string
  status: 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'
  extracted_text?: string
  enable_visual_analysis?: boolean
  created_at: string
}

export interface Judge {
  judge_id: string
  name: string
  role_label?: string | null
  gender?: string
  age?: number
  years_in_vc?: number
  education?: string
  corporate_exp?: boolean
  founder_exp?: boolean
  family_status?: string
  personality?: string
  title?: string
  firm?: string
  expertise?: string
  investment_strategy?: string
  comparison_tracks?: ComparisonTrack[]
  strictness_sd?: number
  variability_sd_multiplier?: number
  novelty_usefulness_bias_sd?: number
  design_sensitivity_persd?: number
  jargon_penalty_persd?: number
  fatigue_rate_per50decks?: number
  speed_mean_min_per_deck?: number
  speed_sd_min?: number
  expertise_match_bonus_sd?: number
  expertise_mismatch_penalty_sd?: number
  current_workload: number
  status?: 'active' | 'archived'
  is_default_pool?: boolean
  display_order?: number | null
  persona_type?: 'synthetic' | 'imported' | 'legacy' | 'custom'
  traits: {
    strictness: number
    risk_tolerance: number
    industry_focus: string[]
    experience_level: number
    authoring_mode?: JudgeAuthoringMode
    prompt_override?: string
    form_notes?: string
  }
}

export type LLMProvider =
  | 'openai-gpt4'
  | 'openai-gpt3.5'
  | 'deepseek'
  | 'grok-beta'
  | 'openai-gpt-oss-120b'
  | 'openai-gpt-oss-20b'
  | 'qwen-qwen3-32b'
  | 'moonshot-kimi-k2-instruct'
  | 'meta-llama-guard-4-12b'
  | 'openai-gpt4o'
  | 'openai-gpt4o-mini'

export interface LLMConfig {
  provider: LLMProvider
  model: string
  description: string
  supportsVision?: boolean
}

export interface Assignment {
  assignment_id: string
  deck_id: string
  judge_id: string
  panel_name?: string
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  created_at: string
}

export interface EvaluationMetric {
  id: string
  name: string
  description: string
  weight: number
  order: number
  min_score?: number
  max_score?: number
  score_step?: number
  subcriteria?: EvaluationSubcriterion[]
  score_anchors?: EvaluationScoreAnchor[]
  calibration_examples?: EvaluationCalibrationExample[]
  evidence_requirements?: string[]
}

export interface EvaluationSubcriterion {
  id: string
  name: string
  description: string
  weight?: number
}

export interface EvaluationScoreAnchor {
  score: number
  label: string
  description: string
}

export interface EvaluationCalibrationExample {
  id: string
  label: string
  score: number
  summary: string
  evidence?: string
  notes?: string
  deck_id?: string
  version_label?: string
}

export interface UserSettings {
  id: string
  team_id: string
  evaluation_metrics: EvaluationMetric[]
  evaluation_prompt_template: string
  visual_analysis_prompt_template?: string
  default_llm_provider?: LLMProvider
  guidance_prompt?: string
  rejection_reasons?: string[]
  created_at: string
  updated_at: string
}

export interface AdminEvaluationSettings {
  settings_id: string
  settings_key: string
  evaluation_metrics: EvaluationMetric[]
  evaluation_prompt_template: string
  visual_analysis_prompt_template?: string
  default_llm_provider: LLMProvider
  guidance_prompt?: string
  active_rubric_group_id?: string | null
  created_at: string
  updated_at: string
}

export interface EvaluationProfile {
  profile_id: string
  owner_user_id: string
  name: string
  description?: string | null
  purpose?: string | null
  rubric_version_id?: string | null
  prompt_version_id?: string | null
  judge_selection: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  status: 'draft' | 'active' | 'archived'
  is_default: boolean
  source_type?: 'system' | 'custom'
  source_profile_id?: string | null
  profile_config?: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

export interface Evaluation {
  evaluation_id: string
  assignment_id: string
  // Legacy columns (kept for backward compatibility)
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  // New dynamic columns
  criterion_scores: Record<string, number>  // { "novelty": 5, "team": 6, ... }
  metrics_config?: EvaluationMetric[]       // Snapshot of metrics used
  prompt_used?: string                       // Snapshot of prompt
  llm_model?: string                         // LLM model used (e.g., "openai-gpt4")
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  comments?: string | null                   // Free-text judge comment
  rejection_reasons: string[]               // Applicable rejection reasons when failing
  recommend_vote?: 'Y' | 'N'
  pass_fail: boolean
  duration_sec?: number
  created_at: string
}

export interface Rubric {
  rubric_id: string
  name: string
  criteria: {
    [key: string]: {
      weight: number
      description: string
    }
  }
  is_active: boolean
  created_at: string
}

export interface RubricGroup {
  group_id: string
  name: string
  description?: string
  metrics: EvaluationMetric[]
  rejection_reasons: string[]
  is_active: boolean
  cohort_id?: string | null  // null = system-level; non-null = cohort-scoped
  created_at: string
  updated_at: string
}

export interface DetailedEvaluationResult {
  score_novelty: number
  score_usefulness: number
  score_team: number
  score_market: number
  score_traction: number
  score_financials: number
  score_story_design: number
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  pass_fail: boolean
  duration_sec?: number
}

export interface VisualAnalysisSlideFinding {
  slide_number: number
  title_guess?: string
  issues: string[]
  highlights?: string[]
  severity?: 'low' | 'medium' | 'high'
}

export interface VisualAnalysis {
  visual_analysis_id: string
  deck_id: string
  model_used: string
  prompt_used?: string
  summary?: string
  themes?: string[]
  recommendations?: string[]
  slide_findings: VisualAnalysisSlideFinding[]
  overall_visual_score?: number
  created_at: string
}

export interface VideoEvidenceTimestamp {
  timestamp: string
  observation: string
}

export type TranscriptProvider =
  | 'groq-whisper'
  | 'openai-whisper'
  | 'youtube-captions'
  | 'loom-native'
  | 'gemini-audio'
  | 'none'

export interface VideoTranscriptSegment {
  start: number
  end: number
  text: string
}

export interface VideoTranscript {
  text: string
  provider: TranscriptProvider
  model: string
  segments?: VideoTranscriptSegment[]
}

export interface VideoAnalysisNormalizedOutput {
  summary: string
  problem: string
  solution: string
  target_customer: string
  business_model: string
  traction: string
  team: string
  market: string
  strengths: string[]
  risks: string[]
  delivery_notes: string[]
  unanswered_questions: string[]
  evidence_timestamps: VideoEvidenceTimestamp[]
  transcript?: VideoTranscript
}

// ─────────────────────────────────────────────────────────────
// Cohort / Team System types (Phase 1)
// ─────────────────────────────────────────────────────────────

export type ProgramType = 'incubator' | 'course' | 'accelerator' | 'competition' | 'other'

export interface Cohort {
  cohort_id: string
  name: string
  description?: string | null
  program_type?: ProgramType | null
  created_by: string
  admin_user_id?: string | null
  status: 'active' | 'archived'
  created_at: string
  updated_at: string
  // Joined fields (not always present — depends on the query)
  admin_profile?: Pick<Profile, 'full_name' | 'user_id'>
  member_count?: number
}

export interface CohortMember {
  cohort_member_id: string
  cohort_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  // Joined fields
  profile?: Pick<Profile, 'full_name' | 'organization' | 'expertise' | 'role'>
  account_role?: Profile['role'] | null
  role_mismatch?: boolean
}

export interface CohortEvaluationSettings {
  settings_id: string
  cohort_id: string
  evaluation_metrics: EvaluationMetric[] | null       // null = inherit system default
  evaluation_prompt_template: string | null
  visual_analysis_prompt_template: string | null
  default_llm_provider: LLMProvider | null
  guidance_prompt: string | null
  active_rubric_group_id: string | null
  evaluation_profile_id: string | null
  updated_at: string
}

/**
 * Result returned by the PDF test runner (ephemeral — never saved to DB).
 */
export interface PdfTestResult {
  score: number
  pass_fail: boolean
  criterion_scores: Record<string, number>
  feedback_pros: string[]
  feedback_cons: string[]
  recommendations: string[]
  reject_reasons?: string[]
  judge_used: string  // which judge persona was used
}
