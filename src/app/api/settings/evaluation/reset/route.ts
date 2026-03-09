import { NextRequest, NextResponse } from 'next/server'
import { resetToDefaults, getUserSettings } from '@/lib/settings-manager'
import { requireRole } from '@/lib/server-auth'

/**
 * POST /api/settings/evaluation/reset
 * Reset evaluation settings to defaults
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const { team_id } = body

    if (!team_id) {
      return NextResponse.json(
        { error: 'team_id is required' },
        { status: 400 }
      )
    }

    const result = await resetToDefaults(team_id, db)

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      )
    }

    // Fetch updated settings
    const settings = await getUserSettings(team_id, db)

    return NextResponse.json({
      success: true,
      metrics: settings?.evaluation_metrics,
      promptTemplate: settings?.evaluation_prompt_template,
      visualPromptTemplate: settings?.visual_analysis_prompt_template,
    })
  } catch (error) {
    console.error('Error resetting settings:', error)
    return NextResponse.json(
      { error: 'Failed to reset settings' },
      { status: 500 }
    )
  }
}
