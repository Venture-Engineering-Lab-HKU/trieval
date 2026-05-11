/**
 * Server-side cohort utilities.
 * Import these in API route handlers — do NOT import in client components.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { AdminEvaluationSettings, CohortEvaluationSettings, EvaluationMetric, LLMProvider } from '@/lib/types'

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

  const { data } = await db
    .from('cohorts')
    .select('cohort_id')
    .eq('admin_user_id', userId)
    .eq('status', 'active')
    .single()

  return data?.cohort_id ?? null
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
  const { data } = await db
    .from('cohorts')
    .select('cohort_id')
    .eq('cohort_id', cohortId)
    .eq('admin_user_id', adminUserId)
    .single()

  return !!data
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
  const { data: cohortSettings } = await db
    .from('cohort_evaluation_settings')
    .select('*')
    .eq('cohort_id', cohortId)
    .maybeSingle()

  // 2. Always fetch system defaults as the fallback
  const { data: systemSettings } = await db
    .from('admin_evaluation_settings')
    .select('*')
    .eq('settings_key', 'default')
    .maybeSingle()

  const sys = systemSettings as AdminEvaluationSettings | null
  const coh = cohortSettings as CohortEvaluationSettings | null

  // Determine if any cohort override exists
  const hasCohortOverride = !!(
    coh?.evaluation_metrics ||
    coh?.evaluation_prompt_template ||
    coh?.visual_analysis_prompt_template ||
    coh?.default_llm_provider ||
    coh?.guidance_prompt ||
    coh?.active_rubric_group_id
  )

  return {
    evaluation_metrics:
      coh?.evaluation_metrics ?? sys?.evaluation_metrics ?? null,
    evaluation_prompt_template:
      coh?.evaluation_prompt_template ?? sys?.evaluation_prompt_template ?? null,
    visual_analysis_prompt_template:
      coh?.visual_analysis_prompt_template ?? sys?.visual_analysis_prompt_template ?? null,
    default_llm_provider:
      (coh?.default_llm_provider ?? sys?.default_llm_provider ?? null) as LLMProvider | null,
    guidance_prompt:
      coh?.guidance_prompt ?? sys?.guidance_prompt ?? null,
    active_rubric_group_id:
      coh?.active_rubric_group_id ?? sys?.active_rubric_group_id ?? null,
    _source: hasCohortOverride ? 'cohort' : 'system',
  }
}
