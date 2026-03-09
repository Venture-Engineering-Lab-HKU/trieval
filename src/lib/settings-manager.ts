import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { EvaluationMetric, UserSettings } from './types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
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
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq('team_id', teamId)

  if (error) {
    console.error('Error updating user settings:', error)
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
  if (metrics.length > 15) {
    errors.push('Maximum 15 metrics allowed')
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

    const minScore = metric.min_score ?? 1
    const maxScore = metric.max_score ?? 7
    if (minScore < 0 || maxScore <= minScore) {
      errors.push(
        `Metric ${index + 1}: Invalid score range (${minScore}-${maxScore})`
      )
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
      },
      {
        id: 'business_development_potential',
        name: 'Business Development Potential',
        description: 'Market expansion potential, partnerships, GTM strength, and commercial viability',
        weight: 20,
        order: 2,
        min_score: 1,
        max_score: 10,
      },
      {
        id: 'innovativeness',
        name: 'Innovativeness',
        description: 'Originality, differentiation, and defensibility of the idea or solution',
        weight: 25,
        order: 3,
        min_score: 1,
        max_score: 10,
      },
      {
        id: 'research_and_development',
        name: 'Research & Development',
        description: 'Technical depth, R&D maturity, and ability to sustain product improvement',
        weight: 15,
        order: 4,
        min_score: 1,
        max_score: 10,
      },
    ],
    evaluation_prompt_template: `You are {{judge_name}}, a {{judge_title}} at {{judge_firm}} with {{judge_years}} years of experience in venture capital.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the following pitch deck on these criteria (use a 1-10 scale for each):

{{criteria_list}}

Pitch Deck Content:
{{deck_content}}

Based on your analysis, provide a structured evaluation in the following JSON format:
{{example_scores_json}}

Important:
- Each score must be between 1-10
- Use the EXACT criterion IDs shown in the example above (not the criterion names)
- Provide specific, actionable feedback in pros, cons, and recommendations
- Base your decision on whether you would invite this team for further discussions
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
  return updateUserSettings(teamId, defaults, dbClient)
}
