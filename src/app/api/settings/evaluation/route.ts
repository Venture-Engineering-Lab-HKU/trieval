import { NextRequest, NextResponse } from 'next/server'
import { getUserSettings, updateUserSettings } from '@/lib/settings-manager'
import { EvaluationMetric } from '@/lib/types'
import { requireRole } from '@/lib/server-auth'

/**
 * GET /api/settings/evaluation
 * Get evaluation settings for a team
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const searchParams = request.nextUrl.searchParams
    const teamId = searchParams.get('team_id')

    if (!teamId) {
      return NextResponse.json(
        { error: 'team_id is required' },
        { status: 400 }
      )
    }

    const settings = await getUserSettings(teamId, db)

    if (!settings) {
      return NextResponse.json(
        { error: 'Settings not found for this team' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      metrics: settings.evaluation_metrics,
      promptTemplate: settings.evaluation_prompt_template,
      visualPromptTemplate: settings.visual_analysis_prompt_template,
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
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const { team_id, metrics, promptTemplate, visualPromptTemplate } = body

    if (!team_id) {
      return NextResponse.json(
        { error: 'team_id is required' },
        { status: 400 }
      )
    }

    const updates: {
      evaluation_metrics?: EvaluationMetric[]
      evaluation_prompt_template?: string
      visual_analysis_prompt_template?: string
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

    const result = await updateUserSettings(team_id, updates, db)

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      )
    }

    // Fetch updated settings
    const updatedSettings = await getUserSettings(team_id, db)

    return NextResponse.json({
      success: true,
      metrics: updatedSettings?.evaluation_metrics,
      promptTemplate: updatedSettings?.evaluation_prompt_template,
      visualPromptTemplate: updatedSettings?.visual_analysis_prompt_template,
    })
  } catch (error) {
    console.error('Error updating settings:', error)
    return NextResponse.json(
      { error: 'Failed to update settings' },
      { status: 500 }
    )
  }
}
