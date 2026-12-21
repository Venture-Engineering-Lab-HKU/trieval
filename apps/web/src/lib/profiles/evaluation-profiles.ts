import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getDefaultSettings,
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/profiles/settings-manager'
import { effectiveLLMProvider } from '@/lib/llm/llm-providers'
import type { EvaluationMetric, EvaluationProfile } from '@/lib/types'
import type { ReviewerSelectionMode } from '@/lib/evaluation-agent/types'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from './default-pitch-judges'

export const SYSTEM_EVALUATION_PROFILE_ID = 'venture-pitch-review'

type ProfileRow = EvaluationProfile & {
  default_system_judge_ids: unknown
  default_custom_judge_ids: unknown
}

export type EvaluationProfileSummary = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  rubric_version_id?: string | null
  prompt_version_id?: string | null
  judge_selection: ReviewerSelectionMode
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  status: 'draft' | 'active' | 'archived'
  is_default: boolean
  source_profile_id?: string | null
  source_type: 'system' | 'custom'
  created_at: string
  updated_at: string
}

export type EvaluationProfileRuntime = {
  profile: EvaluationProfileSummary
  settings: EffectiveEvaluationSettings
  reviewerSelection: ReviewerSelectionMode
  requestedJudgeIds: string[]
  candidateJudgeIds: string[]
  snapshot: Record<string, unknown>
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
}

export function getVirtualSystemEvaluationProfile(): EvaluationProfileSummary {
  return {
    profile_id: SYSTEM_EVALUATION_PROFILE_ID,
    name: 'Venture Pitch Review',
    description: 'Default review setup for startup pitch decks.',
    purpose: 'Evaluate investor readiness, evidence, narrative, execution risk, and deck quality.',
    rubric_version_id: null,
    prompt_version_id: null,
    judge_selection: 'random',
    default_system_judge_ids: [...DEFAULT_PITCH_DECK_JUDGE_IDS],
    default_custom_judge_ids: [],
    status: 'active',
    is_default: true,
    source_profile_id: null,
    source_type: 'system',
    created_at: '',
    updated_at: '',
  }
}

function normalizeProfile(row: ProfileRow): EvaluationProfileSummary {
  return {
    profile_id: row.profile_id,
    name: row.name,
    description: row.description,
    purpose: row.purpose,
    rubric_version_id: row.rubric_version_id,
    prompt_version_id: row.prompt_version_id,
    judge_selection: row.judge_selection === 'manual' ? 'manual' : 'random',
    default_system_judge_ids: stringArray(row.default_system_judge_ids),
    default_custom_judge_ids: stringArray(row.default_custom_judge_ids),
    status: row.status,
    is_default: Boolean(row.is_default),
    source_profile_id: row.source_profile_id,
    source_type: 'custom',
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function listEvaluationProfiles(input: {
  db: SupabaseClient
  ownerUserId: string
}): Promise<EvaluationProfileSummary[]> {
  const { data, error } = await input.db
    .from('evaluation_profiles')
    .select('*')
    .eq('owner_user_id', input.ownerUserId)
    .neq('status', 'archived')
    .order('is_default', { ascending: false })
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)

  return [
    getVirtualSystemEvaluationProfile(),
    ...((data || []) as ProfileRow[]).map(normalizeProfile),
  ]
}

export async function getCohortEvaluationProfileId(input: {
  db: SupabaseClient
  cohortId: string
}): Promise<string | null> {
  const { data, error } = await input.db
    .from('cohort_evaluation_settings')
    .select('evaluation_profile_id')
    .eq('cohort_id', input.cohortId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return typeof data?.evaluation_profile_id === 'string' ? data.evaluation_profile_id : null
}

async function readProfile(input: {
  db: SupabaseClient
  profileId?: string | null
  ownerUserId?: string | null
}): Promise<EvaluationProfileSummary | null> {
  if (!input.profileId || input.profileId === SYSTEM_EVALUATION_PROFILE_ID) {
    return getVirtualSystemEvaluationProfile()
  }
  if (!isUuid(input.profileId)) return null

  let query = input.db
    .from('evaluation_profiles')
    .select('*')
    .eq('profile_id', input.profileId)
    .neq('status', 'archived')

  if (input.ownerUserId) {
    query = query.eq('owner_user_id', input.ownerUserId)
  }

  const { data, error } = await query.maybeSingle()
  if (error) throw new Error(error.message)
  return data ? normalizeProfile(data as ProfileRow) : null
}

async function profileSettings(input: {
  db: SupabaseClient
  profile: EvaluationProfileSummary
  fallback: EffectiveEvaluationSettings
}): Promise<EffectiveEvaluationSettings> {
  if (input.profile.source_type === 'system') {
    const defaults = getDefaultSettings()
    return {
      evaluation_metrics: defaults.evaluation_metrics,
      evaluation_prompt_template: defaults.evaluation_prompt_template,
      visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
      default_llm_provider: effectiveLLMProvider(input.fallback.default_llm_provider),
      guidance_prompt: defaults.guidance_prompt || '',
      rejection_reasons: [],
    }
  }

  const [rubricResult, promptResult] = await Promise.all([
    input.profile.rubric_version_id
      ? input.db
          .from('evaluation_rubric_versions')
          .select('metrics, rejection_reasons, description')
          .eq('rubric_version_id', input.profile.rubric_version_id)
          .neq('status', 'archived')
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    input.profile.prompt_version_id
      ? input.db
          .from('evaluation_prompt_versions')
          .select('prompt_template, visual_prompt_template, guidance_prompt')
          .eq('prompt_version_id', input.profile.prompt_version_id)
          .neq('status', 'archived')
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  if (rubricResult.error) throw new Error(rubricResult.error.message)
  if (promptResult.error) throw new Error(promptResult.error.message)

  const rubric = rubricResult.data as { metrics?: unknown; rejection_reasons?: unknown; description?: unknown } | null
  const prompt = promptResult.data as {
    prompt_template?: string | null
    visual_prompt_template?: string | null
    guidance_prompt?: string | null
  } | null

  return {
    evaluation_metrics: Array.isArray(rubric?.metrics)
      ? rubric.metrics as EvaluationMetric[]
      : input.fallback.evaluation_metrics,
    evaluation_prompt_template: prompt?.prompt_template || input.fallback.evaluation_prompt_template,
    visual_analysis_prompt_template: prompt?.visual_prompt_template || input.fallback.visual_analysis_prompt_template,
    default_llm_provider: effectiveLLMProvider(input.fallback.default_llm_provider),
    guidance_prompt: prompt?.guidance_prompt || input.fallback.guidance_prompt || '',
    rejection_reasons: Array.isArray(rubric?.rejection_reasons)
      ? rubric.rejection_reasons as string[]
      : input.fallback.rejection_reasons || [],
    rubric_description: Array.isArray(rubric?.metrics) && typeof rubric?.description === 'string' ? rubric.description : null,
  }
}

/**
 * What a saved template scores with, without a deck: its rubric's criteria and
 * the judges it names. Null for the default template or one the owner lacks.
 */
export async function readTemplateForQuestions(input: {
  db: SupabaseClient
  ownerUserId: string
  profileId: string
}): Promise<{ profile: EvaluationProfileSummary; metrics: EvaluationMetric[]; rubricDescription: string | null; judgeIds: string[] } | null> {
  if (input.profileId === SYSTEM_EVALUATION_PROFILE_ID) return null
  const profile = await readProfile({ db: input.db, profileId: input.profileId, ownerUserId: input.ownerUserId })
  if (!profile || profile.source_type === 'system') return null
  const settings = await profileSettings({ db: input.db, profile, fallback: getDefaultSettings() as EffectiveEvaluationSettings })
  const customIds = profile.default_custom_judge_ids.map((id) => id.startsWith('custom:') ? id : `custom:${id}`)
  return {
    profile,
    metrics: settings.evaluation_metrics,
    rubricDescription: settings.rubric_description ?? null,
    judgeIds: [...profile.default_system_judge_ids, ...customIds],
  }
}

export async function resolveEvaluationProfileRuntime(input: {
  db: SupabaseClient
  ownerUserId?: string | null
  teamId: string
  cohortId?: string | null
  explicitProfileId?: string | null
}): Promise<EvaluationProfileRuntime | null> {
  const cohortProfileId = input.cohortId
    ? await getCohortEvaluationProfileId({ db: input.db, cohortId: input.cohortId })
    : null
  const profileId = input.explicitProfileId || cohortProfileId

  if (!profileId) return null

  const fallback = input.cohortId
    ? await getEffectiveCohortEvaluationSettings(input.cohortId, input.db)
    : await getEffectiveEvaluationSettings(input.teamId, input.db)

  const profile = await readProfile({
    db: input.db,
    profileId,
    ownerUserId: input.cohortId ? null : input.ownerUserId,
  })
  if (!profile) return null

  const settings = await profileSettings({ db: input.db, profile, fallback })
  const customIds = profile.default_custom_judge_ids.map((id) => id.startsWith('custom:') ? id : `custom:${id}`)
  const profileJudgeIds = [...profile.default_system_judge_ids, ...customIds]
  const requestedJudgeIds = profile.judge_selection === 'manual' && profileJudgeIds.length <= 3
    ? [...profile.default_system_judge_ids, ...customIds]
    : []
  const candidateJudgeIds = profileJudgeIds.length > 0 ? profileJudgeIds : []

  return {
    profile,
    settings,
    reviewerSelection: candidateJudgeIds.length > 3 ? 'random' : profile.judge_selection,
    requestedJudgeIds,
    candidateJudgeIds,
    snapshot: {
      profile_id: profile.profile_id,
      name: profile.name,
      source_type: profile.source_type,
      rubric_version_id: profile.rubric_version_id,
      prompt_version_id: profile.prompt_version_id,
      judge_selection: profile.judge_selection,
      default_system_judge_ids: profile.default_system_judge_ids,
      default_custom_judge_ids: profile.default_custom_judge_ids,
      candidate_judge_ids: candidateJudgeIds,
    },
  }
}
