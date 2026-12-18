import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'

export type TeamSection = 'overview' | 'submissions' | 'leaderboard' | 'rubric' | 'analysis' | 'members' | 'settings'

export type CohortDetail = TeamSettingsCohort & {
  description?: string | null
  member_count?: number
  access_role?: 'super_admin' | 'team_admin' | 'entrepreneur' | 'evaluator' | 'member' | null
  can_manage?: boolean
  /** Founder submit link token (managers only); null when the link is off. */
  submit_token?: string | null
  tracks?: string[]
}

export type AnalyticsSummary = {
  coverage?: { reportLimit: number; reportsReturned: number; reportsAvailable: number; reportsSampled: boolean;
    legacyLimit: number; legacyReturned: number; legacyAvailable: number; legacySampled: boolean;
    reviewerRows: number; reviewerDetailsIncluded: boolean; scoresNormalized: boolean; snapshot: string }
  totalDecks: number
  totalJobs?: number
  totalAssignments?: number
  entrepreneurCount: number
  evaluatorCount: number
  totalReports: number
  averageScore: number | null
  scoreStdDev: number | null
  passRate: number | null
  recommendedRate: number | null
  scoreScaleMax: number
  scoreTrend: Array<{ date: string; avgScore: number | null; reports: number }>
  scoreDistribution: Array<{ range: string; count: number }>
  criteriaPerformance: Array<{ criterion: string; label: string; average: number | null; stdDev: number | null; count: number }>
  decisionBreakdown: Array<{ decision: string; label: string; count: number; color: string }>
  evaluatorComparison: Array<{ key: string; label: string; evaluations: number; average: number | null; stdDev: number | null }>
  recentReports?: Array<{
    report_id: string
    deck_id: string
    team_name?: string | null
    average_score: number | null
    pass_rate: number | null
    decision: string
    created_at: string
  }>
}

export type DeckRow = {
  deck_id: string
  cohort_id?: string | null
  version?: string | null
  branch_name?: string | null
  branch_order?: number | null
  status: string
  file_url?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  created_at: string
  team_name?: string | null
  pitch_video_url?: string | null
  pitch_video_status?: 'submitted' | 'missing'
  average_score?: number | null
  scale_max?: number | null
  evaluation_count?: number | null
  pass_rate?: string | null
  latest_report_at?: string | null
  evaluation_source?: string | null
  teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
}

export type Member = {
  member_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  profiles: {
    email?: string | null
    full_name?: string | null
    organization?: string | null
    expertise?: string | null
  } | null
}

export type Invitation = {
  invitation_id: string
  email: string
  invited_role: 'entrepreneur' | 'evaluator' | 'team_admin'
  status: string
  created_at: string
  expires_at?: string | null
}

export type AiEvaluator = {
  reviewer_id: string
  custom_judge_id?: string
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  strictness?: number | null
  risk_tolerance?: number | null
  industry_focus?: string[] | null
  experience_level?: number | null
  authoring_mode?: 'form' | 'prompt' | null
  prompt_override?: string | null
  source: 'system' | 'custom'
  status?: string | null
  is_default_pool?: boolean | null
  display_order?: number | null
  persona_type?: string | null
  training_examples?: Array<{
    id?: string
    title?: string | null
    url?: string | null
    industry?: string | null
    score?: string | null
    notes?: string | null
    created_at?: string | null
  }>
}
