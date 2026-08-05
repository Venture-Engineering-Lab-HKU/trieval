import { NextRequest, NextResponse } from 'next/server'
import {
  getEffectiveEvaluationSettings,
  resetAdminEvaluationSettingsToDefaults,
} from '@/lib/profiles/settings-manager'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

/**
 * POST /api/settings/evaluation/reset
 * Reset global evaluation settings to defaults (super_admin only)
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const result = await resetAdminEvaluationSettingsToDefaults(db)

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      )
    }

    // Clear the active rubric group link so default metrics aren't synced back into a group
    await db
      .from('admin_evaluation_settings')
      .update({ active_rubric_group_id: null, updated_at: new Date().toISOString() })
      .eq('settings_key', 'default')

    await db
      .from('rubric_groups')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('is_active', true)

    // Fetch updated settings
    const settings = await getEffectiveEvaluationSettings(undefined, db)

    return NextResponse.json({
      success: true,
      metrics: settings?.evaluation_metrics,
      promptTemplate: settings?.evaluation_prompt_template,
      visualPromptTemplate: settings?.visual_analysis_prompt_template,
      defaultLlmProvider: settings?.default_llm_provider,
      guidancePrompt: settings?.guidance_prompt || '',
      activeRubricGroupId: null,
    })
  } catch (error) {
    console.error('Error resetting settings:', error)
    return NextResponse.json(
      { error: 'Failed to reset settings' },
      { status: 500 }
    )
  }
}
