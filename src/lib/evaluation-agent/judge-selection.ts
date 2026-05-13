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

function normalizeCustomJudge(row: Record<string, unknown>): Judge {
  const traits = row.traits && typeof row.traits === 'object' ? row.traits : {}
  return normalizeJudge({
    judge_id: `custom:${String(row.custom_judge_id || '')}`,
    name: String(row.name || 'Custom Reviewer'),
    title: typeof row.title === 'string' ? row.title : 'Custom Reviewer',
    firm: typeof row.firm === 'string' ? row.firm : 'User panel',
    expertise: typeof row.expertise === 'string' ? row.expertise : 'General',
    personality: typeof row.personality === 'string' ? row.personality : 'Analytical',
    investment_strategy: typeof row.investment_strategy === 'string' ? row.investment_strategy : 'Balanced evaluation',
    years_in_vc: typeof row.years_in_vc === 'number' ? row.years_in_vc : 5,
    current_workload: 0,
    traits: {
      strictness: Number((traits as { strictness?: unknown }).strictness || 3),
      risk_tolerance: Number((traits as { risk_tolerance?: unknown }).risk_tolerance || 3),
      industry_focus: Array.isArray((traits as { industry_focus?: unknown }).industry_focus)
        ? ((traits as { industry_focus?: string[] }).industry_focus || ['General'])
        : ['General'],
      experience_level: Number((traits as { experience_level?: unknown }).experience_level || 3),
      authoring_mode: row.authoring_mode === 'prompt' ? 'prompt' : 'form',
      prompt_override: typeof row.prompt_override === 'string' ? row.prompt_override : undefined,
    },
  })
}

async function getTeamOwnerId(db: SupabaseClient, teamId: string): Promise<string | null> {
  if (!teamId) return null
  const { data } = await db
    .from('teams')
    .select('owner_user_id')
    .eq('team_id', teamId)
    .maybeSingle()

  return typeof data?.owner_user_id === 'string' ? data.owner_user_id : null
}

async function getPreviousJudgeIds(db: SupabaseClient, teamId: string): Promise<Set<string>> {
  const { data } = await db
    .from('reviewer_evaluations')
    .select('judge_id, custom_judge_id, evaluation_reports!inner(team_id)')
    .eq('evaluation_reports.team_id', teamId)

  const ids = (data || []).flatMap((row: { judge_id?: string | null; custom_judge_id?: string | null }) => [
    row.judge_id || null,
    row.custom_judge_id ? `custom:${row.custom_judge_id}` : null,
  ])

  return new Set(ids.filter(Boolean) as string[])
}

function sampleReviewers(reviewers: Judge[], count: number): Judge[] {
  if (count <= 0 || reviewers.length === 0) return []

  const pool = [...reviewers]
  const selected: Judge[] = []

  while (selected.length < count && pool.length > 0) {
    const keys = pool.map((judge) => {
      const workload = Math.max(0, judge.current_workload || 0)
      const weight = 1 / (1 + workload)
      const random = Math.random()
      const key = -Math.log(random === 0 ? Number.MIN_VALUE : random) / weight
      return { judge, key }
    })

    keys.sort((a, b) => a.key - b.key)
    const next = keys[0]?.judge
    if (!next) break

    selected.push(next)
    const nextIndex = pool.findIndex((judge) => judge.judge_id === next.judge_id)
    if (nextIndex >= 0) {
      pool.splice(nextIndex, 1)
    }
  }

  return selected
}

export async function incrementReviewerWorkloads(db: SupabaseClient, reviewers: Judge[]) {
  const systemJudges = reviewers.filter((judge) => !judge.judge_id.startsWith('custom:'))

  for (const judge of systemJudges) {
    const nextWorkload = (judge.current_workload || 0) + 1
    const { error } = await db
      .from('judges')
      .update({ current_workload: nextWorkload })
      .eq('judge_id', judge.judge_id)

    if (error) {
      throw new EvaluationAgentError(
        `Failed to increment workload for judge ${judge.judge_id}`,
        'Reviewers are unavailable right now'
      )
    }
  }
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

    const systemJudgeIds = requestedJudgeIds.filter((id) => !id.startsWith('custom:'))
    const customJudgeIds = requestedJudgeIds
      .filter((id) => id.startsWith('custom:'))
      .map((id) => id.replace(/^custom:/, ''))

    const { data, error } = systemJudgeIds.length > 0
      ? await input.db
          .from('judges')
          .select('*')
          .in('judge_id', systemJudgeIds)
      : { data: [], error: null }

    const ownerUserId = await getTeamOwnerId(input.db, input.teamId)
    const { data: customData, error: customError } = customJudgeIds.length > 0 && ownerUserId
      ? await input.db
          .from('custom_judges')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .in('custom_judge_id', customJudgeIds)
          .neq('status', 'archived')
      : { data: [], error: null }

    const normalized = [
      ...((data || []) as Partial<Judge>[]).map((judge) => normalizeJudge(judge)),
      ...((customData || []) as Record<string, unknown>[]).map((judge) => normalizeCustomJudge(judge)),
    ]

    if (error || customError || normalized.length !== count) {
      throw new EvaluationAgentError('One or more selected judges were not found', 'One or more reviewers are unavailable', 400)
    }

    return normalized
  }

  const previousJudgeIds = input.avoidPreviousJudges
    ? await getPreviousJudgeIds(input.db, input.teamId)
    : new Set<string>()

  const ownerUserId = await getTeamOwnerId(input.db, input.teamId)

  const { data, error } = await input.db
      .from('judges')
      .select('*')
      .order('current_workload', { ascending: true })

  const { data: customData, error: customError } = ownerUserId
    ? await input.db
        .from('custom_judges')
        .select('*')
        .eq('owner_user_id', ownerUserId)
        .eq('is_default_pool', true)
        .neq('status', 'archived')
        .order('updated_at', { ascending: false })
    : { data: [], error: null }

  if (error || customError || !data) {
    throw new EvaluationAgentError('Failed to load reviewers', 'Reviewers are unavailable right now')
  }

  const allReviewers = [
    ...data.map((judge) => normalizeJudge(judge as Partial<Judge>)),
    ...((customData || []) as Record<string, unknown>[]).map((judge) => normalizeCustomJudge(judge)),
  ]

  const available = allReviewers.filter((judge) => !previousJudgeIds.has(judge.judge_id))
  if (input.avoidPreviousJudges && available.length < count) {
    throw new EvaluationAgentError(
      'Not enough fresh reviewers are available',
      `Only ${available.length} fresh reviewer${available.length === 1 ? '' : 's'} available. Turn off "Use fresh judges" or add more reviewers.`,
      400
    )
  }

  const candidatePool = input.avoidPreviousJudges ? available : allReviewers
  const selected = sampleReviewers(candidatePool, count)

  if (selected.length < count) {
    throw new EvaluationAgentError('Not enough reviewers are configured', 'Not enough reviewers are available')
  }

  return selected
}
