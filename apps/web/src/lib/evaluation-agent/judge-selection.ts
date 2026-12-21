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
    role_label: row.role_label,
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
    status: row.status === 'archived' ? 'archived' : 'active',
    is_default_pool: Boolean(row.is_default_pool),
    display_order: row.display_order ?? null,
    persona_type: row.persona_type,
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
    role_label: typeof row.role_label === 'string' ? row.role_label : null,
    title: typeof row.title === 'string' ? row.title : 'Custom Reviewer',
    firm: typeof row.firm === 'string' ? row.firm : 'User panel',
    expertise: typeof row.expertise === 'string' ? row.expertise : 'General',
    personality: typeof row.personality === 'string' ? row.personality : 'Analytical',
    investment_strategy: typeof row.investment_strategy === 'string' ? row.investment_strategy : 'Balanced evaluation',
    years_in_vc: typeof row.years_in_vc === 'number' ? row.years_in_vc : 5,
    current_workload: 0,
    status: row.status === 'archived' ? 'archived' : 'active',
    is_default_pool: row.is_default_pool !== false,
    display_order: typeof row.display_order === 'number' ? row.display_order : null,
    persona_type: 'custom',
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

async function getCohortOwnerIds(db: SupabaseClient, cohortId?: string | null): Promise<string[]> {
  if (!cohortId) return []

  const ids = new Set<string>()

  const { data: cohort } = await db
    .from('cohorts')
    .select('admin_user_id, created_by')
    .eq('cohort_id', cohortId)
    .maybeSingle()

  if (typeof cohort?.admin_user_id === 'string') ids.add(cohort.admin_user_id)
  if (typeof cohort?.created_by === 'string') ids.add(cohort.created_by)

  const { data: admins } = await db
    .from('cohort_admins')
    .select('user_id')
    .eq('cohort_id', cohortId)

  for (const admin of admins ?? []) {
    if (typeof admin.user_id === 'string') ids.add(admin.user_id)
  }

  return Array.from(ids)
}

function getCustomJudgeCohortId(row: Record<string, unknown>): string | null {
  const traits = row.traits && typeof row.traits === 'object' ? row.traits as Record<string, unknown> : {}
  const scopedCohortId = traits.team_cohort_id
  return typeof scopedCohortId === 'string' ? scopedCohortId : null
}

function customJudgeBelongsToCohort(row: Record<string, unknown>, cohortId?: string | null): boolean {
  if (!cohortId) return true
  const scopedCohortId = getCustomJudgeCohortId(row)
  return typeof scopedCohortId !== 'string' || scopedCohortId === cohortId
}

function customJudgeIsAllowed(
  row: Record<string, unknown>,
  ownerUserIds: string[],
  cohortId?: string | null
): boolean {
  const ownerUserId = typeof row.owner_user_id === 'string' ? row.owner_user_id : null
  const ownerMatches = ownerUserId ? ownerUserIds.includes(ownerUserId) : false
  const cohortMatches = cohortId ? getCustomJudgeCohortId(row) === cohortId : false
  return cohortMatches || (ownerMatches && customJudgeBelongsToCohort(row, cohortId))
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

function selectCohortAwareReviewers(reviewers: Judge[], count: number, cohortId?: string | null): Judge[] {
  if (!cohortId) return sampleReviewers(reviewers, count)

  const customReviewers = reviewers.filter((judge) => judge.judge_id.startsWith('custom:'))
  if (customReviewers.length === 0) return sampleReviewers(reviewers, count)

  const selectedCustom = sampleReviewers(customReviewers, Math.min(count, customReviewers.length))
  if (selectedCustom.length >= count) return selectedCustom

  const selectedIds = new Set(selectedCustom.map((judge) => judge.judge_id))
  const remaining = reviewers.filter((judge) => !selectedIds.has(judge.judge_id))
  return [
    ...selectedCustom,
    ...sampleReviewers(remaining, count - selectedCustom.length),
  ]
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

/**
 * The judges a template names, as a job would load them: system judges by id
 * and the owner's own custom judges (custom:<id>). Unknown or archived ones
 * are left out. Used to write a template's questions when it is saved.
 */
export async function loadTemplateJudges(db: SupabaseClient, ownerUserId: string, judgeIds: readonly string[]): Promise<Judge[]> {
  const ids = Array.from(new Set(judgeIds)).filter(Boolean)
  const systemIds = ids.filter((id) => !id.startsWith('custom:'))
  const customIds = ids.filter((id) => id.startsWith('custom:')).map((id) => id.replace(/^custom:/, ''))
  const [system, custom] = await Promise.all([
    systemIds.length
      ? db.from('judges').select('*').in('judge_id', systemIds).neq('status', 'archived')
      : Promise.resolve({ data: [], error: null }),
    customIds.length
      ? db.from('custom_judges').select('*').in('custom_judge_id', customIds).eq('owner_user_id', ownerUserId).neq('status', 'archived')
      : Promise.resolve({ data: [], error: null }),
  ])
  if (system.error) throw new Error(system.error.message)
  if (custom.error) throw new Error(custom.error.message)
  const byId = new Map([
    ...((system.data || []) as Partial<Judge>[]).map((judge) => normalizeJudge(judge)),
    ...((custom.data || []) as Record<string, unknown>[]).map((judge) => normalizeCustomJudge(judge)),
  ].map((judge) => [judge.judge_id, judge]))
  return ids.map((id) => byId.get(id)).filter((judge): judge is Judge => Boolean(judge))
}

export async function selectReviewers(input: {
  db: SupabaseClient
  teamId: string
  cohortId?: string | null
  mode: ReviewerSelectionMode
  requestedJudgeIds?: string[]
  candidateJudgeIds?: string[]
  avoidPreviousJudges?: boolean
  count?: number
}): Promise<Judge[]> {
  const count = input.count || DEFAULT_REVIEWER_COUNT
  const requestedJudgeIds = Array.from(new Set(input.requestedJudgeIds || [])).filter(Boolean)
  const candidateJudgeIds = Array.from(new Set(input.candidateJudgeIds || [])).filter(Boolean)

  if (input.mode === 'manual') {
    if (requestedJudgeIds.length < DEFAULT_REVIEWER_COUNT) {
      throw new EvaluationAgentError(
        `Manual reviewer selection requires at least ${DEFAULT_REVIEWER_COUNT} judges`,
        `Choose at least ${DEFAULT_REVIEWER_COUNT} reviewers`,
        400
      )
    }

    if (requestedJudgeIds.length !== count) {
      throw new EvaluationAgentError(
        `Manual reviewer selection expected ${count} judges but received ${requestedJudgeIds.length}`,
        'The selected reviewer panel could not be validated',
        400
      )
    }

    if (candidateJudgeIds.length > 0) {
      const candidateSet = new Set(candidateJudgeIds)
      const outsideProfilePool = requestedJudgeIds.filter((id) => !candidateSet.has(id))
      if (outsideProfilePool.length > 0) {
        throw new EvaluationAgentError(
          'One or more selected judges are outside the profile pool',
          'Choose reviewers from the selected profile',
          400
        )
      }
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
          .neq('status', 'archived')
      : { data: [], error: null }

    const ownerUserIds = input.cohortId
      ? await getCohortOwnerIds(input.db, input.cohortId)
      : []
    const fallbackOwnerId = ownerUserIds.length === 0
      ? await getTeamOwnerId(input.db, input.teamId)
      : null
    const customOwnerIds = ownerUserIds.length > 0
      ? ownerUserIds
      : fallbackOwnerId ? [fallbackOwnerId] : []

    const customQuery = input.db
      .from('custom_judges')
      .select('*')
      .in('custom_judge_id', customJudgeIds)
      .neq('status', 'archived')

    const { data: customData, error: customError } = customJudgeIds.length > 0 && customOwnerIds.length > 0
      ? await customQuery
      : { data: [], error: null }

    const scopedCustomData = ((customData || []) as Record<string, unknown>[])
      .filter((judge) => customJudgeIsAllowed(judge, customOwnerIds, input.cohortId))

    const normalized = [
      ...((data || []) as Partial<Judge>[]).map((judge) => normalizeJudge(judge)),
      ...scopedCustomData.map((judge) => normalizeCustomJudge(judge)),
    ]

    if (error || customError || normalized.length !== count) {
      throw new EvaluationAgentError('One or more selected judges were not found', 'One or more reviewers are unavailable', 400)
    }

    const byId = new Map(normalized.map((judge) => [judge.judge_id, judge]))
    return requestedJudgeIds.map((judgeId) => byId.get(judgeId)).filter((judge): judge is Judge => Boolean(judge))
  }

  const previousJudgeIds = input.avoidPreviousJudges
    ? await getPreviousJudgeIds(input.db, input.teamId)
    : new Set<string>()

  const ownerUserIds = input.cohortId
    ? await getCohortOwnerIds(input.db, input.cohortId)
    : []
  const fallbackOwnerId = ownerUserIds.length === 0
    ? await getTeamOwnerId(input.db, input.teamId)
    : null
  const customOwnerIds = ownerUserIds.length > 0
    ? ownerUserIds
    : fallbackOwnerId ? [fallbackOwnerId] : []

  const systemQuery = input.db
    .from('judges')
    .select('*')
    .neq('status', 'archived')
    .eq('is_default_pool', true)
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('current_workload', { ascending: true })

  const { data, error } = await systemQuery

  const customQuery = input.db
    .from('custom_judges')
    .select('*')
    .in('owner_user_id', customOwnerIds)
    .eq('is_default_pool', true)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })

  const { data: customData, error: customError } = customOwnerIds.length > 0
    ? await customQuery
    : { data: [], error: null }

  const candidateCustomIds = candidateJudgeIds
    .filter((id) => id.startsWith('custom:'))
    .map((id) => id.replace(/^custom:/, ''))

  const { data: candidateCustomData, error: candidateCustomError } = candidateCustomIds.length > 0
    ? await input.db
        .from('custom_judges')
        .select('*')
        .in('custom_judge_id', candidateCustomIds)
        .neq('status', 'archived')
    : { data: [], error: null }

  if (error || customError || candidateCustomError || !data) {
    throw new EvaluationAgentError('Failed to load reviewers', 'Reviewers are unavailable right now')
  }

  const customRowsById = new Map<string, Record<string, unknown>>()
  for (const row of [
    ...((customData || []) as Record<string, unknown>[]),
    ...((candidateCustomData || []) as Record<string, unknown>[]),
  ]) {
    const id = typeof row.custom_judge_id === 'string' ? row.custom_judge_id : null
    if (id) customRowsById.set(id, row)
  }

  const scopedCustomData = Array.from(customRowsById.values())
    .filter((judge) => customJudgeIsAllowed(judge, customOwnerIds, input.cohortId))

  const allReviewers = [
    ...data.map((judge) => normalizeJudge(judge as Partial<Judge>)),
    ...scopedCustomData.map((judge) => normalizeCustomJudge(judge)),
  ]

  const candidateSet = new Set(candidateJudgeIds)
  const candidateReviewers = candidateSet.size > 0
    ? allReviewers.filter((judge) => candidateSet.has(judge.judge_id))
    : allReviewers

  const available = candidateReviewers.filter((judge) => !previousJudgeIds.has(judge.judge_id))
  if (input.avoidPreviousJudges && available.length < count) {
    throw new EvaluationAgentError(
      'Not enough fresh reviewers are available',
      `Only ${available.length} fresh reviewer${available.length === 1 ? '' : 's'} available. Turn off "Use fresh judges" or add more reviewers.`,
      400
    )
  }

  const candidatePool = input.avoidPreviousJudges ? available : candidateReviewers
  const selected = selectCohortAwareReviewers(candidatePool, count, input.cohortId)

  if (selected.length < count) {
    throw new EvaluationAgentError('Not enough reviewers are configured', 'Not enough reviewers are available')
  }

  return selected
}
