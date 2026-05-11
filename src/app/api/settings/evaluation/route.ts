import { NextRequest, NextResponse } from 'next/server'
import {
  getEffectiveEvaluationSettings,
  getAdminEvaluationSettings,
  updateAdminEvaluationSettings,
} from '@/lib/settings-manager'
import { isKnownLLMProvider } from '@/lib/llm-providers'
import { EvaluationMetric, LLMProvider } from '@/lib/types'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

/**
 * GET /api/settings/evaluation
 * Get global evaluation settings (super_admin only)
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const [settings, adminSettings] = await Promise.all([
      getEffectiveEvaluationSettings(undefined, db),
      getAdminEvaluationSettings(db),
    ])

    return NextResponse.json({
      metrics: settings?.evaluation_metrics || [],
      promptTemplate: settings?.evaluation_prompt_template || '',
      visualPromptTemplate: settings?.visual_analysis_prompt_template || '',
      defaultLlmProvider: settings?.default_llm_provider || 'openai-gpt4',
      guidancePrompt: settings?.guidance_prompt || '',
      activeRubricGroupId: (adminSettings as (typeof adminSettings & { active_rubric_group_id?: string }) | null)?.active_rubric_group_id ?? null,
    })
  } catch (error) {
    console.error('Error fetching settings:', error)
    return NextResponse.json(
      { error: 'Failed to fetch settings' },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/settings/evaluation
 * Update evaluation settings
 */
export async function PUT(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const {
      metrics,
      promptTemplate,
      visualPromptTemplate,
      defaultLlmProvider,
      guidancePrompt,
    } = body

    if (
      defaultLlmProvider !== undefined &&
      !isKnownLLMProvider(defaultLlmProvider)
    ) {
      return NextResponse.json({ error: 'Invalid LLM provider' }, { status: 400 })
    }

    const updates: {
      evaluation_metrics?: EvaluationMetric[]
      evaluation_prompt_template?: string
      visual_analysis_prompt_template?: string
      default_llm_provider?: LLMProvider
      guidance_prompt?: string
    } = {}

    if (metrics !== undefined) {
      updates.evaluation_metrics = metrics
    }

    if (promptTemplate !== undefined) {
      updates.evaluation_prompt_template = promptTemplate
    }

    if (visualPromptTemplate !== undefined) {
      updates.visual_analysis_prompt_template = visualPromptTemplate
    }

    if (defaultLlmProvider !== undefined) {
      updates.default_llm_provider = defaultLlmProvider
    }

    if (guidancePrompt !== undefined) {
      updates.guidance_prompt = guidancePrompt
    }

    const result = await updateAdminEvaluationSettings(updates, db)

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      )
    }

    // If there is an active rubric group and metrics were updated, sync back to the group
    if (updates.evaluation_metrics) {
      const adminSettings = await getAdminEvaluationSettings(db)
      const activeGroupId = (adminSettings as (typeof adminSettings & { active_rubric_group_id?: string }) | null)?.active_rubric_group_id
      if (activeGroupId) {
        await db
          .from('rubric_groups')
          .update({
            metrics: updates.evaluation_metrics,
            updated_at: new Date().toISOString(),
          })
          .eq('group_id', activeGroupId)
      }
    }

    // Fetch updated settings
    const [updatedSettings, updatedAdmin] = await Promise.all([
      getEffectiveEvaluationSettings(undefined, db),
      getAdminEvaluationSettings(db),
    ])

    return NextResponse.json({
      success: true,
      metrics: updatedSettings?.evaluation_metrics,
      promptTemplate: updatedSettings?.evaluation_prompt_template,
      visualPromptTemplate: updatedSettings?.visual_analysis_prompt_template,
      defaultLlmProvider: updatedSettings?.default_llm_provider,
      guidancePrompt: updatedSettings?.guidance_prompt || '',
      activeRubricGroupId: (updatedAdmin as (typeof updatedAdmin & { active_rubric_group_id?: string }) | null)?.active_rubric_group_id ?? null,
    })
  } catch (error) {
    console.error('Error updating settings:', error)
    return NextResponse.json(
      { error: 'Failed to update settings' },
      { status: 500 }
    )
  }
}
