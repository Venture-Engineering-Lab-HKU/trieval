import type { SupabaseClient } from '@supabase/supabase-js'
import type { Judge } from '@/lib/types'
import { DEFAULT_REVIEWER_COUNT } from './constants'
import { EvaluationAgentError } from './errors'
import type { ReviewerSelectionMode } from './types'

function normalizeJudge(row: Partial<Judge>): Judge {
  const traits = row.traits && typeof row.traits === 'object' ? row.traits : {}
  return {
    judge_id: row.judge_id || 'unknown',
    name: row.name || 'Anonymous Judge',
    gender: row.gender,
    age: row.age,
    years_in_vc: row.years_in_vc || 5,
    education: row.education,
    corporate_exp: row.corporate_exp,
    founder_exp: row.founder_exp,
    family_status: row.family_status,
    personality: row.personality || 'Analytical',
    title: row.title || 'Venture Capitalist',
    firm: row.firm || 'Venture Capital Firm',
    expertise: row.expertise || 'General',
    investment_strategy: row.investment_strategy || 'Balanced growth and value',
    comparison_tracks: row.comparison_tracks,
    strictness_sd: row.strictness_sd,
    variability_sd_multiplier: row.variability_sd_multiplier,
    novelty_usefulness_bias_sd: row.novelty_usefulness_bias_sd,
    design_sensitivity_persd: row.design_sensitivity_persd,
    jargon_penalty_persd: row.jargon_penalty_persd,
    fatigue_rate_per50decks: row.fatigue_rate_per50decks,
    speed_mean_min_per_deck: row.speed_mean_min_per_deck,
    speed_sd_min: row.speed_sd_min,
    expertise_match_bonus_sd: row.expertise_match_bonus_sd,
    expertise_mismatch_penalty_sd: row.expertise_mismatch_penalty_sd,
    current_workload: row.current_workload || 0,
    traits: {
      strictness: Number((traits as { strictness?: unknown }).strictness || 3),
      risk_tolerance: Number((traits as { risk_tolerance?: unknown }).risk_tolerance || 3),
      industry_focus: Array.isArray((traits as { industry_focus?: unknown }).industry_focus)
        ? ((traits as { industry_focus?: string[] }).industry_focus || ['General'])
        : ['General'],
      experience_level: Number((traits as { experience_level?: unknown }).experience_level || 3),
      authoring_mode: (traits as Judge['traits']).authoring_mode,
      prompt_override: (traits as Judge['traits']).prompt_override,
      form_notes: (traits as Judge['traits']).form_notes,
    },
  }
}

async function getPreviousJudgeIds(db: SupabaseClient, teamId: string): Promise<Set<string>> {
  const { data } = await db
    .from('reviewer_evaluations')
    .select('judge_id, evaluation_reports!inner(team_id)')
    .eq('evaluation_reports.team_id', teamId)

  return new Set((data || []).map((row: { judge_id?: string | null }) => row.judge_id).filter(Boolean) as string[])
}

export async function selectReviewers(input: {
  db: SupabaseClient
  teamId: string
  mode: ReviewerSelectionMode
  requestedJudgeIds?: string[]
  avoidPreviousJudges?: boolean
  count?: number
}): Promise<Judge[]> {
  const count = input.count || DEFAULT_REVIEWER_COUNT
  const requestedJudgeIds = Array.from(new Set(input.requestedJudgeIds || [])).filter(Boolean)

  if (input.mode === 'manual') {
    if (requestedJudgeIds.length !== count) {
      throw new EvaluationAgentError(
        `Manual reviewer selection requires exactly ${count} judges`,
        `Choose exactly ${count} reviewers`,
        400
      )
    }

    const { data, error } = await input.db
      .from('judges')
      .select('*')
      .in('judge_id', requestedJudgeIds)

    if (error || !data || data.length !== count) {
      throw new EvaluationAgentError('One or more selected judges were not found', 'One or more reviewers are unavailable', 400)
    }

    return data.map((judge) => normalizeJudge(judge as Partial<Judge>))
  }

  const previousJudgeIds = input.avoidPreviousJudges
    ? await getPreviousJudgeIds(input.db, input.teamId)
    : new Set<string>()

  const { data, error } = await input.db
    .from('judges')
    .select('*')
    .order('current_workload', { ascending: true })

  if (error || !data) {
    throw new EvaluationAgentError('Failed to load reviewers', 'Reviewers are unavailable right now')
  }

  const available = data
    .map((judge) => normalizeJudge(judge as Partial<Judge>))
    .filter((judge) => !previousJudgeIds.has(judge.judge_id))

  const selected = available.slice(0, count)
  if (selected.length < count) {
    const fallback = data
      .map((judge) => normalizeJudge(judge as Partial<Judge>))
      .filter((judge) => !selected.some((item) => item.judge_id === judge.judge_id))
      .slice(0, count - selected.length)
    selected.push(...fallback)
  }

  if (selected.length < count) {
    throw new EvaluationAgentError('Not enough reviewers are configured', 'Not enough reviewers are available')
  }

  return selected
}
