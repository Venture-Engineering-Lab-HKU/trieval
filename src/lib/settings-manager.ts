import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AdminEvaluationSettings, EvaluationMetric, LLMProvider, UserSettings } from './types'
import { DEFAULT_LLM_PROVIDER, isKnownLLMProvider } from './llm-providers'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export type EffectiveEvaluationSettings = {
  evaluation_metrics: EvaluationMetric[]
  evaluation_prompt_template: string
  visual_analysis_prompt_template?: string
  default_llm_provider: LLMProvider
  guidance_prompt: string
  rejection_reasons: string[]
}

/**
 * Get user settings for a team
 */
export async function getUserSettings(
  teamId: string,
  dbClient: SupabaseClient = supabase
): Promise<UserSettings | null> {
  const { data, error } = await dbClient
    .from('user_settings')
    .select('*')
    .eq('team_id', teamId)
    .single()

  if (error) {
    console.error('Error fetching user settings:', error)
    return null
  }

  return data as UserSettings
}

export async function getAdminEvaluationSettings(
  dbClient: SupabaseClient = supabase
): Promise<AdminEvaluationSettings | null> {
  const { data, error } = await dbClient
    .from('admin_evaluation_settings')
    .select('*')
    .eq('settings_key', 'default')
    .maybeSingle()

  if (error) {
    console.error('Error fetching admin evaluation settings:', error)
    return null
  }

  return data as AdminEvaluationSettings | null
}

async function fetchRubricGroup(
  activeRubricGroupId: string | null | undefined,
  dbClient: SupabaseClient
): Promise<{ metrics: EvaluationMetric[]; rejection_reasons: string[] } | null> {
  if (!activeRubricGroupId) return null
  const { data } = await dbClient
    .from('rubric_groups')
    .select('metrics, rejection_reasons')
    .eq('group_id', activeRubricGroupId)
    .maybeSingle()
  const metrics = (data as { metrics?: unknown })?.metrics
  const reasons = (data as { rejection_reasons?: unknown })?.rejection_reasons
  return {
    metrics: Array.isArray(metrics) ? (metrics as EvaluationMetric[]) : [],
    rejection_reasons: Array.isArray(reasons) ? (reasons as string[]) : [],
  }
}

export function normalizeEvaluationMetrics(metrics: EvaluationMetric[]): EvaluationMetric[] {
  return metrics.map((metric) => ({
    ...metric,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
  }))
}

export async function getEffectiveEvaluationSettings(
  teamId?: string,
  dbClient: SupabaseClient = supabase
): Promise<EffectiveEvaluationSettings> {
  const adminSettings = await getAdminEvaluationSettings(dbClient)
  if (adminSettings) {
    const activeRubricGroup = await fetchRubricGroup(adminSettings.active_rubric_group_id, dbClient)
    const metrics = activeRubricGroup?.metrics?.length
      ? activeRubricGroup.metrics
      : adminSettings.evaluation_metrics
    return {
      evaluation_metrics: normalizeEvaluationMetrics(metrics),
      evaluation_prompt_template: adminSettings.evaluation_prompt_template,
      visual_analysis_prompt_template: adminSettings.visual_analysis_prompt_template,
      default_llm_provider: adminSettings.default_llm_provider || DEFAULT_LLM_PROVIDER,
      guidance_prompt: adminSettings.guidance_prompt || '',
      rejection_reasons: activeRubricGroup?.rejection_reasons ?? [],
    }
  }

  if (teamId) {
    const fallback = await getUserSettings(teamId, dbClient)
    if (fallback) {
      return {
        evaluation_metrics: normalizeEvaluationMetrics(fallback.evaluation_metrics),
        evaluation_prompt_template: fallback.evaluation_prompt_template,
        visual_analysis_prompt_template: fallback.visual_analysis_prompt_template,
        default_llm_provider: fallback.default_llm_provider || DEFAULT_LLM_PROVIDER,
        guidance_prompt: fallback.guidance_prompt || '',
        rejection_reasons: [],
      }
    }
  }

  const defaults = getDefaultSettings()
  return {
    evaluation_metrics: defaults.evaluation_metrics,
    evaluation_prompt_template: defaults.evaluation_prompt_template,
    visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
    default_llm_provider: defaults.default_llm_provider || DEFAULT_LLM_PROVIDER,
    guidance_prompt: defaults.guidance_prompt || '',
    rejection_reasons: [],
  }
}

/**
 * Update user settings
 */
export async function updateUserSettings(
  teamId: string,
  updates: {
    evaluation_metrics?: EvaluationMetric[]
    evaluation_prompt_template?: string
    visual_analysis_prompt_template?: string
  },
  dbClient: SupabaseClient = supabase
): Promise<{ success: boolean; error?: string }> {
  // Validate before updating
  if (updates.evaluation_metrics) {
    updates.evaluation_metrics = normalizeEvaluationMetrics(updates.evaluation_metrics)
    const validation = validateMetrics(updates.evaluation_metrics)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  if (updates.evaluation_prompt_template) {
    const validation = validatePromptTemplate(updates.evaluation_prompt_template)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  if (updates.visual_analysis_prompt_template) {
    const validation = validateVisualPromptTemplate(updates.visual_analysis_prompt_template)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  const { error } = await dbClient
    .from('user_settings')
    .update({
      evaluation_metrics: updates.evaluation_metrics,
      evaluation_prompt_template: updates.evaluation_prompt_template,
      visual_analysis_prompt_template: updates.visual_analysis_prompt_template,
      updated_at: new Date().toISOString(),
    })
    .eq('team_id', teamId)

  if (error) {
    console.error('Error updating user settings:', error)
    return { success: false, error: error.message }
  }

  return { success: true }
}

export async function updateAdminEvaluationSettings(
  updates: {
    evaluation_metrics?: EvaluationMetric[]
    evaluation_prompt_template?: string
    visual_analysis_prompt_template?: string
    default_llm_provider?: LLMProvider
    guidance_prompt?: string
  },
  dbClient: SupabaseClient = supabase
): Promise<{ success: boolean; error?: string }> {
  if (updates.evaluation_metrics) {
    updates.evaluation_metrics = normalizeEvaluationMetrics(updates.evaluation_metrics)
    const validation = validateMetrics(updates.evaluation_metrics)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  if (updates.evaluation_prompt_template) {
    const validation = validatePromptTemplate(updates.evaluation_prompt_template)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  if (updates.visual_analysis_prompt_template) {
    const validation = validateVisualPromptTemplate(updates.visual_analysis_prompt_template)
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(', ') }
    }
  }

  if (
    updates.default_llm_provider !== undefined &&
    !isKnownLLMProvider(updates.default_llm_provider)
  ) {
    return { success: false, error: 'Invalid LLM provider' }
  }

  const { error } = await dbClient
    .from('admin_evaluation_settings')
    .upsert(
      {
        settings_key: 'default',
        ...updates,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'settings_key',
      }
    )

  if (error) {
    console.error('Error updating admin evaluation settings:', error)
    return { success: false, error: error.message }
  }

  return { success: true }
}

/**
 * Validate evaluation metrics
 */
export function validateMetrics(metrics: EvaluationMetric[]): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Check minimum length
  if (metrics.length === 0) {
    errors.push('At least 1 metric is required')
  }

  // Check maximum length
  if (metrics.length > 100) {
    errors.push('Maximum 100 metrics allowed')
  }

  // Check weights sum to 100
  const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0)
  if (Math.abs(totalWeight - 100) > 0.01) {
    errors.push(`Weights must sum to 100% (current: ${totalWeight}%)`)
  }

  // Check for duplicate IDs
  const ids = metrics.map((m) => m.id)
  const uniqueIds = new Set(ids)
  if (ids.length !== uniqueIds.size) {
    errors.push('Metric IDs must be unique')
  }

  // Check individual metrics
  metrics.forEach((metric, index) => {
    if (!metric.id || metric.id.trim() === '') {
      errors.push(`Metric ${index + 1}: ID is required`)
    }

    if (!metric.name || metric.name.trim() === '') {
      errors.push(`Metric ${index + 1}: Name is required`)
    }

    if (!metric.description || metric.description.trim() === '') {
      warnings.push(`Metric ${index + 1}: Description is recommended for better LLM evaluation`)
    }

    if (metric.weight < 1 || metric.weight > 50) {
      errors.push(`Metric ${index + 1}: Weight must be between 1-50% (current: ${metric.weight}%)`)
    }

    if (typeof metric.order !== 'number') {
      errors.push(`Metric ${index + 1}: Order must be a number`)
    }

    if (metric.subcriteria !== undefined) {
      if (!Array.isArray(metric.subcriteria)) {
        errors.push(`Metric ${index + 1}: Subcriteria must be an array`)
      } else if (metric.subcriteria.length > 12) {
        errors.push(`Metric ${index + 1}: Maximum 12 subcriteria allowed`)
      } else {
        const subcriterionIds = new Set<string>()
        metric.subcriteria.forEach((subcriterion, subIndex) => {
          if (!subcriterion.id || subcriterion.id.trim() === '') {
            errors.push(`Metric ${index + 1}, subcriterion ${subIndex + 1}: ID is required`)
          }
          if (subcriterion.id && subcriterionIds.has(subcriterion.id)) {
            errors.push(`Metric ${index + 1}: Subcriterion IDs must be unique`)
          }
          if (subcriterion.id) subcriterionIds.add(subcriterion.id)
          if (!subcriterion.name || subcriterion.name.trim() === '') {
            errors.push(`Metric ${index + 1}, subcriterion ${subIndex + 1}: Name is required`)
          }
          if (!subcriterion.description || subcriterion.description.trim() === '') {
            warnings.push(`Metric ${index + 1}, subcriterion ${subIndex + 1}: Description is recommended`)
          }
          if (subcriterion.weight !== undefined) {
            const subWeight = Number(subcriterion.weight)
            if (!Number.isFinite(subWeight) || subWeight < 0 || subWeight > 100) {
              errors.push(`Metric ${index + 1}, subcriterion ${subIndex + 1}: Weight must be between 0 and 100`)
            }
          }
        })
      }
    }

    if (metric.score_anchors !== undefined) {
      if (!Array.isArray(metric.score_anchors)) {
        errors.push(`Metric ${index + 1}: Score anchors must be an array`)
      } else if (metric.score_anchors.length > 12) {
        errors.push(`Metric ${index + 1}: Maximum 12 score anchors allowed`)
      } else {
        metric.score_anchors.forEach((anchor, anchorIndex) => {
          if (!anchor.label || anchor.label.trim() === '') {
            errors.push(`Metric ${index + 1}, score anchor ${anchorIndex + 1}: Label is required`)
          }
          if (!anchor.description || anchor.description.trim() === '') {
            warnings.push(`Metric ${index + 1}, score anchor ${anchorIndex + 1}: Description is recommended`)
          }
          const score = Number(anchor.score)
          if (!Number.isFinite(score) || score < 1 || score > 10) {
            errors.push(`Metric ${index + 1}, score anchor ${anchorIndex + 1}: Score must be between 1 and 10`)
          }
        })
      }
    }

    if (metric.calibration_examples !== undefined) {
      if (!Array.isArray(metric.calibration_examples)) {
        errors.push(`Metric ${index + 1}: Calibration examples must be an array`)
      } else if (metric.calibration_examples.length > 24) {
        errors.push(`Metric ${index + 1}: Maximum 24 calibration examples allowed`)
      } else {
        const exampleIds = new Set<string>()
        metric.calibration_examples.forEach((example, exampleIndex) => {
          if (!example.id || example.id.trim() === '') {
            errors.push(`Metric ${index + 1}, calibration example ${exampleIndex + 1}: ID is required`)
          }
          if (example.id && exampleIds.has(example.id)) {
            errors.push(`Metric ${index + 1}: Calibration example IDs must be unique`)
          }
          if (example.id) exampleIds.add(example.id)
          if (!example.label || example.label.trim() === '') {
            errors.push(`Metric ${index + 1}, calibration example ${exampleIndex + 1}: Label is required`)
          }
          if (!example.summary || example.summary.trim() === '') {
            errors.push(`Metric ${index + 1}, calibration example ${exampleIndex + 1}: Summary is required`)
          }
          const score = Number(example.score)
          if (!Number.isFinite(score) || score < 1 || score > 10) {
            errors.push(`Metric ${index + 1}, calibration example ${exampleIndex + 1}: Score must be between 1 and 10`)
          }
        })
      }
    }
  })

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Validate prompt template
 */
export function validatePromptTemplate(template: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Check if template is not empty
  if (!template || template.trim() === '') {
    errors.push('Prompt template cannot be empty')
  }

  // Check for required placeholder
  if (!template.includes('{{criteria_list}}')) {
    errors.push('Prompt template must include {{criteria_list}} placeholder')
  }

  // Check for unknown placeholders
  const knownPlaceholders = [
    'judge_name',
    'judge_title',
    'judge_firm',
    'judge_years',
    'judge_expertise',
    'judge_personality',
    'judge_investment_strategy',
    'judge_traits',
    'criteria_list',
    'deck_content',
    'guidance_prompt',
    'example_scores_json',
  ]

  const placeholderRegex = /\{\{(\w+)\}\}/g
  let match
  while ((match = placeholderRegex.exec(template)) !== null) {
    const placeholder = match[1]
    if (!knownPlaceholders.includes(placeholder)) {
      warnings.push(`Unknown placeholder: {{${placeholder}}}`)
    }
  }

  // Check minimum length
  if (template.length < 100) {
    warnings.push('Prompt template seems very short. Consider adding more context for better evaluations.')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

export function validateVisualPromptTemplate(template: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!template || template.trim().length === 0) {
    errors.push('Visual analysis prompt template cannot be empty')
  }

  if (!template.includes('{{deck_content}}')) {
    errors.push('Visual prompt must include {{deck_content}} placeholder')
  }

  if (!template.includes('{{deck_url}}')) {
    warnings.push('Consider including {{deck_url}} so the model can reference slides')
  }

  if (template.length < 80) {
    warnings.push('Prompt template seems short; richer instructions lead to better analyses.')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Get default settings
 */
export function getDefaultSettings(): Omit<UserSettings, 'id' | 'team_id' | 'created_at' | 'updated_at'> {
  return {
    evaluation_metrics: [
      {
        id: 'team_competency',
        name: 'Team Competency',
        description: 'Team capability, complementary skills, execution quality, and domain expertise',
        weight: 40,
        order: 1,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      },
      {
        id: 'business_development_potential',
        name: 'Business Development Potential',
        description: 'Market expansion potential, partnerships, GTM strength, and commercial viability',
        weight: 20,
        order: 2,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      },
      {
        id: 'innovativeness',
        name: 'Innovativeness',
        description: 'Originality, differentiation, and defensibility of the idea or solution',
        weight: 25,
        order: 3,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      },
      {
        id: 'research_and_development',
        name: 'Research & Development',
        description: 'Technical depth, R&D maturity, and ability to sustain product improvement',
        weight: 15,
        order: 4,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      },
    ],
    evaluation_prompt_template: `You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the following pitch deck on these criteria (use a 1-10 scale for each, with one decimal place when useful):

{{criteria_list}}

Pitch Deck Content:
{{deck_content}}

Based on your analysis, provide a structured evaluation in the following JSON format:
{{example_scores_json}}

Important:
- Each score must be between 1-10
- Use one decimal place when useful
- Use the EXACT criterion IDs shown in the example above (not the criterion names)
- Score each criterion independently; do not give similar scores across the board just because the deck feels generally good or generally weak
- It is valid for one criterion to be 9-10 and another to be 3-5 for the same deck when the evidence differs
- First assign the criterion scores, then let the weighted total determine the final pass/fail outcome
- Provide specific, actionable feedback in pros, cons, and recommendations
- Use low scores freely when the evidence is weak, broad, or unconvincing
- Treat 55/100 as the pass threshold and reject when the weighted score falls below that bar
- Be critical and thorough in your evaluation`,
    visual_analysis_prompt_template: `You are an expert venture design partner evaluating the presentation quality of startup pitch decks.

Use this JSON structure:
{
  "overall_visual_score": 0-10 number,
  "summary": "1-2 sentences",
  "themes": ["theme 1", "theme 2"],
  "recommendations": ["action 1", "action 2"],
  "slides": [
    {
      "slide_number": number,
      "title_guess": "optional name",
      "issues": ["issue 1", "issue 2"],
      "highlights": ["positive note"],
      "severity": "low|medium|high"
    }
  ]
}

Deck text:
{{deck_content}}

Deck URL (use if you can inspect slides): {{deck_url}}`,
    default_llm_provider: DEFAULT_LLM_PROVIDER,
    guidance_prompt: '',
  }
}

/**
 * Reset settings to default
 */
export async function resetToDefaults(
  teamId: string,
  dbClient: SupabaseClient = supabase
): Promise<{ success: boolean; error?: string }> {
  const defaults = getDefaultSettings()
  return updateUserSettings(
    teamId,
    {
      evaluation_metrics: defaults.evaluation_metrics,
      evaluation_prompt_template: defaults.evaluation_prompt_template,
      visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
    },
    dbClient
  )
}

export async function resetAdminEvaluationSettingsToDefaults(
  dbClient: SupabaseClient = supabase
): Promise<{ success: boolean; error?: string }> {
  const defaults = getDefaultSettings()
  return updateAdminEvaluationSettings(
    {
      evaluation_metrics: defaults.evaluation_metrics,
      evaluation_prompt_template: defaults.evaluation_prompt_template,
      visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
      default_llm_provider: defaults.default_llm_provider,
      guidance_prompt: defaults.guidance_prompt,
    },
    dbClient
  )
}

/**
 * Returns the effective evaluation settings for a cohort, with full defaults filled in.
 *
 * Resolution order (most specific wins):
 *   cohort_evaluation_settings → admin_evaluation_settings → hard-coded defaults
 *
 * Unlike getEffectiveCohortSettings (in cohort-utils) this function always returns
 * non-null values — making it safe to use directly in evaluation code.
 */
export async function getEffectiveCohortEvaluationSettings(
  cohortId: string,
  dbClient: SupabaseClient = supabase
): Promise<EffectiveEvaluationSettings> {
  // 1. Cohort-specific override
  const { data: cohortSettings } = await dbClient
    .from('cohort_evaluation_settings')
    .select('*')
    .eq('cohort_id', cohortId)
    .maybeSingle()

  // 2. System defaults (same as getEffectiveEvaluationSettings without cohortId)
  const systemSettings = await getAdminEvaluationSettings(dbClient)

  // 3. Hard-coded defaults as last resort
  const defaults = getDefaultSettings()

  const activeRubricGroupId =
    (cohortSettings as { active_rubric_group_id?: string | null } | null)?.active_rubric_group_id ??
    systemSettings?.active_rubric_group_id ??
    null

  const activeRubricGroup = await fetchRubricGroup(activeRubricGroupId, dbClient)

  // Merge: active rubric group > cohort inline override > system > defaults
  const metrics =
    activeRubricGroup?.metrics?.length
      ? activeRubricGroup.metrics
      : (cohortSettings as { evaluation_metrics?: EvaluationMetric[] } | null)?.evaluation_metrics ??
        systemSettings?.evaluation_metrics ??
        defaults.evaluation_metrics

  const promptTemplate =
    (cohortSettings as { evaluation_prompt_template?: string } | null)?.evaluation_prompt_template ??
    systemSettings?.evaluation_prompt_template ??
    defaults.evaluation_prompt_template

  const visualPromptTemplate =
    (cohortSettings as { visual_analysis_prompt_template?: string } | null)?.visual_analysis_prompt_template ??
    systemSettings?.visual_analysis_prompt_template ??
    defaults.visual_analysis_prompt_template

  const llmProvider =
    (cohortSettings as { default_llm_provider?: LLMProvider } | null)?.default_llm_provider ??
    systemSettings?.default_llm_provider ??
    defaults.default_llm_provider ??
    DEFAULT_LLM_PROVIDER

  const guidancePrompt =
    (cohortSettings as { guidance_prompt?: string } | null)?.guidance_prompt ??
    systemSettings?.guidance_prompt ??
    defaults.guidance_prompt ??
    ''

  return {
    evaluation_metrics: normalizeEvaluationMetrics(metrics),
    evaluation_prompt_template: promptTemplate,
    visual_analysis_prompt_template: visualPromptTemplate,
    default_llm_provider: llmProvider,
    guidance_prompt: guidancePrompt,
    rejection_reasons: activeRubricGroup?.rejection_reasons ?? [],
  }
}
