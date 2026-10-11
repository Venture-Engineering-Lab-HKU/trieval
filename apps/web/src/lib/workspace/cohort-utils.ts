/**
 * Server-side cohort utilities.
 * Import these in API route handlers — do NOT import in client components.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppRole } from '@/lib/auth'
import type { AdminEvaluationSettings, CohortEvaluationSettings, EvaluationMetric, LLMProvider } from '@/lib/types'
import { getDefaultSettings, isLegacyEvaluationMetrics, resolveEvaluationMetrics } from '@/lib/profiles/settings-manager'

// ─────────────────────────────────────────────────────────────
// Cohort scoping helpers
// ─────────────────────────────────────────────────────────────

/**
 * Returns the cohort_id owned by the given admin user.
 * Returns null if the user is super_admin (no cohort restriction)
 * or if the admin has no cohort assigned yet.
 */
export async function getAdminCohortId(
  userId: string,
  role: string,
  db: SupabaseClient
): Promise<string | null> {
  if (role === 'super_admin') return null

  const [ownedResult, adminMembershipsResult] = await Promise.all([
    db
      .from('cohorts')
      .select('cohort_id')
      .or(`admin_user_id.eq.${userId},created_by.eq.${userId}`)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle(),
    db
      .from('cohort_admins')
      .select('cohort_id, cohorts!inner(status)')
      .eq('user_id', userId)
      .eq('cohorts.status', 'active')
      .limit(1)
      .maybeSingle(),
  ])

  if (ownedResult.error || adminMembershipsResult.error) throw new Error('Team permissions unavailable')
  const { data: owned } = ownedResult

  if (owned?.cohort_id) return owned.cohort_id

  const { data: adminMembership } = adminMembershipsResult

  return adminMembership?.cohort_id ?? null
}

/**
 * Returns every active cohort managed by the given admin user.
 * Super admins are unscoped and therefore return null.
 */
export async function getAdminCohortIds(
  userId: string,
  role: string,
  db: SupabaseClient
): Promise<string[] | null> {
  if (role === 'super_admin') return null

  const ids = new Set<string>()

  const [ownedResult, adminMembershipsResult] = await Promise.all([
    db
      .from('cohorts')
      .select('cohort_id')
      .or(`admin_user_id.eq.${userId},created_by.eq.${userId}`)
      .eq('status', 'active'),
    db
      .from('cohort_admins')
      .select('cohort_id, cohorts!inner(status)')
      .eq('user_id', userId)
      .eq('cohorts.status', 'active'),
  ])

  if (ownedResult.error || adminMembershipsResult.error) throw new Error('Team permissions unavailable')
  const { data: owned } = ownedResult

  for (const row of owned ?? []) {
    if (row.cohort_id) ids.add(row.cohort_id)
  }

  const { data: adminMemberships } = adminMembershipsResult

  for (const row of adminMemberships ?? []) {
    if (row.cohort_id) ids.add(row.cohort_id)
  }

  return Array.from(ids)
}

/**
 * Verifies that a given cohort belongs to the requesting admin.
 * Used in API routes to prevent cross-cohort access.
 * Returns false if not owned (caller should return 403).
 */
export async function assertCohortOwnership(
  cohortId: string,
  adminUserId: string,
  db: SupabaseClient
): Promise<boolean> {
  const { data: owned, error: ownershipError } = await db
    .from('cohorts')
    .select('cohort_id')
    .eq('cohort_id', cohortId)
    .or(`admin_user_id.eq.${adminUserId},created_by.eq.${adminUserId}`)
    .maybeSingle()

  if (ownershipError) throw new Error('Team permissions unavailable')
  if (owned) return true

  const { data: adminMembership, error: membershipError } = await db
    .from('cohort_admins')
    .select('cohort_admin_id')
    .eq('cohort_id', cohortId)
    .eq('user_id', adminUserId)
    .maybeSingle()

  if (membershipError) throw new Error('Team permissions unavailable')
  return !!adminMembership
}

export type CohortAccessRole = 'team_admin' | 'entrepreneur' | 'evaluator' | 'member'

export type CohortUserAccess = {
  canRead: boolean
  canManage: boolean
  role: CohortAccessRole | null
}

/**
 * Resolves access for user-facing team workspaces. Management and ordinary
 * membership are intentionally separate so read access never grants settings,
 * invitation, or other management permissions.
 */
export async function getCohortUserAccess(
  cohortId: string,
  userId: string,
  db: SupabaseClient
): Promise<CohortUserAccess> {
  const [canManage, membershipResult] = await Promise.all([
    assertCohortOwnership(cohortId, userId, db),
    db
      .from('cohort_members')
      .select('role')
      .eq('cohort_id', cohortId)
      .eq('user_id', userId)
      .order('joined_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  if (membershipResult.error) throw new Error('Team permissions unavailable')
  if (canManage) {
    return { canRead: true, canManage: true, role: 'team_admin' }
  }

  const membershipRole = membershipResult.data?.role
  const role: CohortAccessRole | null =
    membershipRole === 'entrepreneur' || membershipRole === 'evaluator'
      ? membershipRole
      : membershipResult.data
        ? 'member'
        : null

  return {
    canRead: Boolean(role),
    canManage: false,
    role,
  }
}

type DeckAccessInput = {
  authRole: AppRole
  authUserId: string
  submittedByUserId?: string | null
  actingUserId?: string | null
  cohortId?: string | null
  db: SupabaseClient
}

/**
 * Shared deck access check for routes that are used by both entrepreneurs and admin tiers.
 * Entrepreneurs are limited to their own decks. Admin tiers can access decks they created
 * directly or decks that belong to cohorts they manage. Super admins are unrestricted.
 */
export async function canAccessDeck(input: DeckAccessInput): Promise<boolean> {
  const { authRole, authUserId, submittedByUserId, actingUserId, cohortId, db } = input

  if (authRole === 'super_admin') return true
  if (submittedByUserId === authUserId) return true
  if (actingUserId === authUserId) return true
  if (authRole === 'entrepreneur') return false
  if (!cohortId) return false

  return assertCohortOwnership(cohortId, authUserId, db)
}

// ─────────────────────────────────────────────────────────────
// Settings resolution (inheritance chain)
// ─────────────────────────────────────────────────────────────

type EffectiveSettings = {
  evaluation_metrics: EvaluationMetric[] | null
  evaluation_prompt_template: string | null
  visual_analysis_prompt_template: string | null
  default_llm_provider: LLMProvider | null
  guidance_prompt: string | null
  active_rubric_group_id: string | null
  evaluation_profile_id: string | null
  /**
   * Indicates where each value was sourced from.
   * 'cohort' = the cohort has an explicit override for this field.
   * 'system' = fell through to the global admin_evaluation_settings default.
   */
  _source: 'cohort' | 'system'
}

/**
 * Returns the effective evaluation settings for a cohort.
 *
 * Resolution order (most specific wins):
 *   cohort_evaluation_settings → admin_evaluation_settings (system default)
 *
 * If a cohort field is null it means "inherit from system".
 * The returned object always has values for all fields (system defaults fill in gaps).
 */
export async function getEffectiveCohortSettings(
  cohortId: string,
  db: SupabaseClient
): Promise<EffectiveSettings> {
  // 1. Try cohort-specific settings
  const { data: cohortSettings, error: cohortError } = await db
    .from('cohort_evaluation_settings')
    .select('*')
    .eq('cohort_id', cohortId)
    .maybeSingle()

  // 2. Always fetch system defaults as the fallback
  const { data: systemSettings, error: systemError } = await db
    .from('admin_evaluation_settings')
    .select('*')
    .eq('settings_key', 'default')
    .maybeSingle()

  if (cohortError || systemError) throw new Error('Evaluation settings unavailable')

  const sys = systemSettings as AdminEvaluationSettings | null
  const coh = cohortSettings as CohortEvaluationSettings | null
  const defaults = getDefaultSettings()
  const sourceMetrics = coh?.evaluation_metrics ?? sys?.evaluation_metrics ?? defaults.evaluation_metrics
  const hasLegacyMetrics = isLegacyEvaluationMetrics(sourceMetrics)

  // Determine if any cohort override exists
  const hasCohortOverride = !!(
    coh?.evaluation_metrics ||
    coh?.evaluation_prompt_template ||
    coh?.visual_analysis_prompt_template ||
    coh?.default_llm_provider ||
    coh?.guidance_prompt ||
    coh?.active_rubric_group_id ||
    coh?.evaluation_profile_id
  )

  return {
    evaluation_metrics: resolveEvaluationMetrics(sourceMetrics),
    evaluation_prompt_template:
      hasLegacyMetrics ? defaults.evaluation_prompt_template : coh?.evaluation_prompt_template ?? sys?.evaluation_prompt_template ?? defaults.evaluation_prompt_template,
    visual_analysis_prompt_template:
      hasLegacyMetrics ? defaults.visual_analysis_prompt_template ?? null : coh?.visual_analysis_prompt_template ?? sys?.visual_analysis_prompt_template ?? defaults.visual_analysis_prompt_template ?? null,
    default_llm_provider:
      (coh?.default_llm_provider ?? sys?.default_llm_provider ?? defaults.default_llm_provider ?? null) as LLMProvider | null,
    guidance_prompt:
      coh?.guidance_prompt ?? sys?.guidance_prompt ?? defaults.guidance_prompt ?? null,
    active_rubric_group_id:
      hasLegacyMetrics ? null : coh?.active_rubric_group_id ?? sys?.active_rubric_group_id ?? null,
    evaluation_profile_id: coh?.evaluation_profile_id ?? null,
    _source: hasCohortOverride ? 'cohort' : 'system',
  }
}
