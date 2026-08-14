import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getDefaultSettings,
  getEffectiveEvaluationSettings,
  getUserSettings,
  validateMetrics,
  validatePromptTemplate,
  validateVisualPromptTemplate,
  type EffectiveEvaluationSettings,
} from '@/lib/profiles/settings-manager'
import { DEFAULT_LLM_PROVIDER } from '@/lib/llm/llm-providers'
import type { EvaluationMetric, Judge } from '@/lib/types'

export type VersionStatus = 'draft' | 'active' | 'archived'

export type RubricVersion = {
  rubric_version_id: string
  owner_user_id: string
  team_id?: string | null
  source_type: 'system' | 'clone' | 'custom'
  source_rubric_group_id?: string | null
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejection_reasons: string[]
  status: VersionStatus
  is_default: boolean
  created_at: string
  updated_at: string
}

export type PromptVersion = {
  prompt_version_id: string
  owner_user_id: string
  team_id?: string | null
  source_type: 'system' | 'clone' | 'custom'
  name: string
  description?: string | null
  prompt_template: string
  visual_prompt_template?: string | null
  guidance_prompt: string
  status: VersionStatus
  is_default: boolean
  created_at: string
  updated_at: string
}

export type CustomJudge = {
  custom_judge_id: string
  owner_user_id: string
  team_id?: string | null
  evaluation_profile_id?: string | null
  source_judge_id?: string | null
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits: Judge['traits']
  authoring_mode: 'form' | 'prompt'
  prompt_override?: string | null
  status: VersionStatus
  is_default_pool: boolean
  display_order?: number | null
  persona_type?: 'custom' | 'synthetic' | 'imported'
  created_at: string
  updated_at: string
}

export type EvaluationPreferences = {
  team_id?: string | null
  owner_user_id: string
  default_rubric_version_id?: string | null
  default_prompt_version_id?: string | null
  advanced_research_default: boolean
  reviewer_selection_default: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  avoid_previous_judges_default: boolean
}

export const SYSTEM_RUBRIC_ID = 'system-default-rubric'
export const SYSTEM_PROMPT_ID = 'system-default-prompt'

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function defaultPreferences(ownerUserId: string): EvaluationPreferences {
  return {
    owner_user_id: ownerUserId,
    advanced_research_default: false,
    reviewer_selection_default: 'random',
    default_system_judge_ids: [],
    default_custom_judge_ids: [],
    avoid_previous_judges_default: false,
  }
}

export function getVirtualSystemRubric(ownerUserId: string, settings?: EffectiveEvaluationSettings): RubricVersion {
  const defaults = settings || getDefaultSettings()
  return {
    rubric_version_id: SYSTEM_RUBRIC_ID,
    owner_user_id: ownerUserId,
    team_id: null,
    source_type: 'system',
    name: 'Startup Event Admission rubric',
    description: 'Default startup event and program screening rubric maintained by the platform.',
    metrics: defaults.evaluation_metrics,
    rejection_reasons: settings?.rejection_reasons || [],
    status: 'active',
    is_default: true,
    created_at: '',
    updated_at: '',
  }
}

export function getVirtualSystemPrompt(ownerUserId: string, settings?: EffectiveEvaluationSettings): PromptVersion {
  const defaults = settings || getDefaultSettings()
  return {
    prompt_version_id: SYSTEM_PROMPT_ID,
    owner_user_id: ownerUserId,
    team_id: null,
    source_type: 'system',
    name: 'Startup Event Admission instructions',
    description: 'Default stage-aware reviewer instructions maintained by the platform.',
    prompt_template: defaults.evaluation_prompt_template,
    visual_prompt_template: defaults.visual_analysis_prompt_template,
    guidance_prompt: defaults.guidance_prompt || '',
    status: 'active',
    is_default: true,
    created_at: '',
    updated_at: '',
  }
}

export async function listUserEvaluationConfiguration(input: {
  db: SupabaseClient
  ownerUserId: string
}) {
  const [rubrics, prompts, customJudges, systemJudges, systemSettings] = await Promise.all([
    input.db
      .from('evaluation_rubric_versions')
      .select('*')
      .eq('owner_user_id', input.ownerUserId)
      .neq('status', 'archived')
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false }),
    input.db
      .from('evaluation_prompt_versions')
      .select('*')
      .eq('owner_user_id', input.ownerUserId)
      .neq('status', 'archived')
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false }),
    input.db
      .from('custom_judges')
      .select('*')
      .eq('owner_user_id', input.ownerUserId)
      .neq('status', 'archived')
      .order('is_default_pool', { ascending: false })
      .order('updated_at', { ascending: false }),
    input.db
      .from('judges')
      .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, current_workload, traits, status, is_default_pool, display_order, persona_type')
      .neq('status', 'archived')
      .eq('is_default_pool', true)
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('judge_id', { ascending: true }),
    getEffectiveEvaluationSettings(undefined, input.db),
  ])

  if (rubrics.error) throw new Error(rubrics.error.message)
  if (prompts.error) throw new Error(prompts.error.message)
  if (customJudges.error) throw new Error(customJudges.error.message)
  if (systemJudges.error) throw new Error(systemJudges.error.message)

  const preferences = await getGlobalPreferences(input.db, input.ownerUserId)
  const rubricRows = (rubrics.data || []) as RubricVersion[]
  const promptRows = (prompts.data || []) as PromptVersion[]
  const defaultRubric = rubricRows.find((rubric) => rubric.is_default)
  const defaultPrompt = promptRows.find((prompt) => prompt.is_default)

  const resolvedPreferences = {
    ...preferences,
    default_rubric_version_id: preferences.default_rubric_version_id || defaultRubric?.rubric_version_id || null,
    default_prompt_version_id: preferences.default_prompt_version_id || defaultPrompt?.prompt_version_id || null,
  }

  return {
    preferences: resolvedPreferences,
    rubrics: [
      getVirtualSystemRubric(input.ownerUserId, systemSettings),
      ...rubricRows,
    ],
    prompts: [
      getVirtualSystemPrompt(input.ownerUserId, systemSettings),
      ...promptRows,
    ],
    customJudges: (customJudges.data || []) as CustomJudge[],
    systemJudges: (systemJudges.data || []) as Partial<Judge>[],
  }
}

async function getGlobalPreferences(db: SupabaseClient, ownerUserId: string): Promise<EvaluationPreferences> {
  const { data, error } = await db
    .from('team_evaluation_preferences')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .is('team_id', null)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return defaultPreferences(ownerUserId)

  return {
    owner_user_id: ownerUserId,
    team_id: data.team_id,
    default_rubric_version_id: data.default_rubric_version_id,
    default_prompt_version_id: data.default_prompt_version_id,
    advanced_research_default: Boolean(data.advanced_research_default),
    reviewer_selection_default: data.reviewer_selection_default === 'manual' ? 'manual' : 'random',
    default_system_judge_ids: asStringArray(data.default_system_judge_ids),
    default_custom_judge_ids: asStringArray(data.default_custom_judge_ids),
    avoid_previous_judges_default: Boolean(data.avoid_previous_judges_default),
  }
}

export async function upsertGlobalPreferences(input: {
  db: SupabaseClient
  ownerUserId: string
  updates: Partial<EvaluationPreferences>
}) {
  const useSystemRubric = input.updates.default_rubric_version_id === SYSTEM_RUBRIC_ID
  const useSystemPrompt = input.updates.default_prompt_version_id === SYSTEM_PROMPT_ID

  if (useSystemRubric) {
    const { error } = await input.db
      .from('evaluation_rubric_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
    if (error) throw new Error(error.message)
  }

  if (useSystemPrompt) {
    const { error } = await input.db
      .from('evaluation_prompt_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
    if (error) throw new Error(error.message)
  }

  const row = {
    team_id: null,
    owner_user_id: input.ownerUserId,
    default_rubric_version_id:
      useSystemRubric
        ? null
        : input.updates.default_rubric_version_id,
    default_prompt_version_id:
      useSystemPrompt
        ? null
        : input.updates.default_prompt_version_id,
    advanced_research_default: Boolean(input.updates.advanced_research_default),
    reviewer_selection_default: input.updates.reviewer_selection_default === 'manual' ? 'manual' : 'random',
    default_system_judge_ids: input.updates.default_system_judge_ids || [],
    default_custom_judge_ids: input.updates.default_custom_judge_ids || [],
    avoid_previous_judges_default: Boolean(input.updates.avoid_previous_judges_default),
  }

  const { data: existing, error: readError } = await input.db
    .from('team_evaluation_preferences')
    .select('preference_id')
    .eq('owner_user_id', input.ownerUserId)
    .is('team_id', null)
    .maybeSingle()

  if (readError) throw new Error(readError.message)

  const query = existing?.preference_id
    ? input.db
        .from('team_evaluation_preferences')
        .update(row)
        .eq('preference_id', existing.preference_id)
    : input.db
        .from('team_evaluation_preferences')
        .insert(row)

  const { error } = await query

  if (error) throw new Error(error.message)
}

export async function createRubricVersion(input: {
  db: SupabaseClient
  ownerUserId: string
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejectionReasons?: string[]
  makeDefault?: boolean
}): Promise<RubricVersion> {
  const validation = validateMetrics(input.metrics)
  if (!validation.valid) throw new Error(validation.errors.join(', '))

  if (input.makeDefault) {
    await input.db
      .from('evaluation_rubric_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
  }

  const { data, error } = await input.db.from('evaluation_rubric_versions').insert({
    owner_user_id: input.ownerUserId,
    team_id: null,
    source_type: 'custom',
    name: input.name,
    description: input.description || null,
    metrics: input.metrics,
    rejection_reasons: input.rejectionReasons || [],
    status: 'active',
    is_default: Boolean(input.makeDefault),
  }).select('*').single()

  if (error) throw new Error(error.message)
  return data as RubricVersion
}

export async function updateRubricVersion(input: {
  db: SupabaseClient
  ownerUserId: string
  id: string
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejectionReasons?: string[]
  status?: VersionStatus
  isDefault?: boolean
}) {
  const validation = validateMetrics(input.metrics)
  if (!validation.valid) throw new Error(validation.errors.join(', '))

  if (input.isDefault) {
    await input.db
      .from('evaluation_rubric_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
  }

  const { error } = await input.db
    .from('evaluation_rubric_versions')
    .update({
      name: input.name,
      description: input.description || null,
      metrics: input.metrics,
      rejection_reasons: input.rejectionReasons || [],
      status: input.status || 'active',
      is_default: Boolean(input.isDefault),
    })
    .eq('owner_user_id', input.ownerUserId)
    .eq('rubric_version_id', input.id)

  if (error) throw new Error(error.message)
}

export async function createPromptVersion(input: {
  db: SupabaseClient
  ownerUserId: string
  name: string
  description?: string | null
  promptTemplate: string
  visualPromptTemplate?: string | null
  guidancePrompt?: string
  makeDefault?: boolean
}): Promise<PromptVersion> {
  const promptValidation = validatePromptTemplate(input.promptTemplate)
  if (!promptValidation.valid) throw new Error(promptValidation.errors.join(', '))
  if (input.visualPromptTemplate) {
    const visualValidation = validateVisualPromptTemplate(input.visualPromptTemplate)
    if (!visualValidation.valid) throw new Error(visualValidation.errors.join(', '))
  }

  if (input.makeDefault) {
    await input.db
      .from('evaluation_prompt_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
  }

  const { data, error } = await input.db.from('evaluation_prompt_versions').insert({
    owner_user_id: input.ownerUserId,
    team_id: null,
    source_type: 'custom',
    name: input.name,
    description: input.description || null,
    prompt_template: input.promptTemplate,
    visual_prompt_template: input.visualPromptTemplate || null,
    guidance_prompt: input.guidancePrompt || '',
    status: 'active',
    is_default: Boolean(input.makeDefault),
  }).select('*').single()

  if (error) throw new Error(error.message)
  return data as PromptVersion
}

export async function updatePromptVersion(input: {
  db: SupabaseClient
  ownerUserId: string
  id: string
  name: string
  description?: string | null
  promptTemplate: string
  visualPromptTemplate?: string | null
  guidancePrompt?: string
  status?: VersionStatus
  isDefault?: boolean
}) {
  const promptValidation = validatePromptTemplate(input.promptTemplate)
  if (!promptValidation.valid) throw new Error(promptValidation.errors.join(', '))
  if (input.visualPromptTemplate) {
    const visualValidation = validateVisualPromptTemplate(input.visualPromptTemplate)
    if (!visualValidation.valid) throw new Error(visualValidation.errors.join(', '))
  }

  if (input.isDefault) {
    await input.db
      .from('evaluation_prompt_versions')
      .update({ is_default: false })
      .eq('owner_user_id', input.ownerUserId)
      .is('team_id', null)
  }

  const { error } = await input.db
    .from('evaluation_prompt_versions')
    .update({
      name: input.name,
      description: input.description || null,
      prompt_template: input.promptTemplate,
      visual_prompt_template: input.visualPromptTemplate || null,
      guidance_prompt: input.guidancePrompt || '',
      status: input.status || 'active',
      is_default: Boolean(input.isDefault),
    })
    .eq('owner_user_id', input.ownerUserId)
    .eq('prompt_version_id', input.id)

  if (error) throw new Error(error.message)
}

export async function createOrUpdateCustomJudge(input: {
  db: SupabaseClient
  ownerUserId: string
  id?: string
  judge: Partial<CustomJudge>
}) {
  if (!input.judge.name?.trim()) throw new Error('Reviewer name is required')

  const row = {
    owner_user_id: input.ownerUserId,
    team_id: null,
    source_judge_id: input.judge.source_judge_id || null,
    name: input.judge.name.trim(),
    role_label: input.judge.role_label || null,
    title: input.judge.title || null,
    firm: input.judge.firm || null,
    expertise: input.judge.expertise || null,
    personality: input.judge.personality || null,
    investment_strategy: input.judge.investment_strategy || null,
    years_in_vc: input.judge.years_in_vc || null,
    traits: input.judge.traits || {
      strictness: 3,
      risk_tolerance: 3,
      industry_focus: ['General'],
      experience_level: 3,
    },
    authoring_mode: input.judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
    prompt_override: input.judge.prompt_override || null,
    status: input.judge.status || 'active',
    is_default_pool: input.judge.is_default_pool !== false,
    display_order: input.judge.display_order ?? null,
    persona_type: input.judge.persona_type || 'custom',
  }

  if (input.id) {
    const { error } = await input.db
      .from('custom_judges')
      .update(row)
      .eq('owner_user_id', input.ownerUserId)
      .eq('custom_judge_id', input.id)
    if (error) throw new Error(error.message)
    return
  }

  const { error } = await input.db.from('custom_judges').insert(row)
  if (error) throw new Error(error.message)
}

async function findActiveRubric(db: SupabaseClient, ownerUserId: string): Promise<RubricVersion | null> {
  const preferences = await getGlobalPreferences(db, ownerUserId)
  if (preferences.default_rubric_version_id) {
    const { data, error } = await db
      .from('evaluation_rubric_versions')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .eq('rubric_version_id', preferences.default_rubric_version_id)
      .neq('status', 'archived')
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (data) return data as RubricVersion
  }

  const { data, error } = await db
    .from('evaluation_rubric_versions')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .is('team_id', null)
    .eq('is_default', true)
    .neq('status', 'archived')
    .maybeSingle()

  if (error) throw new Error(error.message)
  return (data as RubricVersion | null) || null
}

async function findActivePrompt(db: SupabaseClient, ownerUserId: string): Promise<PromptVersion | null> {
  const preferences = await getGlobalPreferences(db, ownerUserId)
  if (preferences.default_prompt_version_id) {
    const { data, error } = await db
      .from('evaluation_prompt_versions')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .eq('prompt_version_id', preferences.default_prompt_version_id)
      .neq('status', 'archived')
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (data) return data as PromptVersion
  }

  const { data, error } = await db
    .from('evaluation_prompt_versions')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .is('team_id', null)
    .eq('is_default', true)
    .neq('status', 'archived')
    .maybeSingle()

  if (error) throw new Error(error.message)
  return (data as PromptVersion | null) || null
}

export async function getUserEffectiveEvaluationSettings(input: {
  db: SupabaseClient
  ownerUserId: string
  teamId: string
}): Promise<EffectiveEvaluationSettings> {
  const [rubric, prompt, teamSettings] = await Promise.all([
    findActiveRubric(input.db, input.ownerUserId),
    findActivePrompt(input.db, input.ownerUserId),
    getUserSettings(input.teamId, input.db),
  ])

  if (rubric || prompt) {
    const fallback = teamSettings || await getEffectiveEvaluationSettings(input.teamId, input.db)
    return {
      evaluation_metrics: rubric?.metrics || fallback.evaluation_metrics,
      rejection_reasons: rubric?.rejection_reasons || fallback.rejection_reasons || [],
      evaluation_prompt_template: prompt?.prompt_template || fallback.evaluation_prompt_template,
      visual_analysis_prompt_template: prompt?.visual_prompt_template || fallback.visual_analysis_prompt_template,
      guidance_prompt: prompt?.guidance_prompt || fallback.guidance_prompt || '',
      default_llm_provider: fallback.default_llm_provider || DEFAULT_LLM_PROVIDER,
    }
  }

  if (teamSettings) {
    return {
      evaluation_metrics: teamSettings.evaluation_metrics,
      evaluation_prompt_template: teamSettings.evaluation_prompt_template,
      visual_analysis_prompt_template: teamSettings.visual_analysis_prompt_template,
      default_llm_provider: teamSettings.default_llm_provider || DEFAULT_LLM_PROVIDER,
      guidance_prompt: teamSettings.guidance_prompt || '',
      rejection_reasons: [],
    }
  }

  return getEffectiveEvaluationSettings(input.teamId, input.db)
}
