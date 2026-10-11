import { NextRequest, NextResponse } from 'next/server'
import {
  getEffectiveEvaluationSettings,
  getDefaultSettings,
} from '@/lib/profiles/settings-manager'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { workspaceCommand, WorkspaceWriteError, workspaceWriteFailure } from '@/lib/workspace/write-command'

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

  let committed = false
  try {
    await workspaceCommand(db, 'write_workspace_system_settings', {
      p_command: { settings: getDefaultSettings(), reset: true },
    }, 'settings')
    committed = true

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
    const failure = workspaceWriteFailure(committed ? new WorkspaceWriteError('Settings reset, but refresh failed. Reload settings before retrying.', 503, true) : error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
