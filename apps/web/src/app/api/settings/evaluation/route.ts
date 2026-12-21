import { NextRequest, NextResponse } from 'next/server'
import {
  getEffectiveEvaluationSettings,
  getAdminEvaluationSettings,
  normalizeEvaluationMetrics,
  validateMetrics,
  validatePromptTemplate,
  validateVisualPromptTemplate,
} from '@/lib/profiles/settings-manager'
import { effectiveLLMProvider, isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { EvaluationMetric, LLMProvider } from '@/lib/types'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { resolveProductionReviewerEngine } from '@/lib/evaluation-agent/reviewer-engine'
import { workspaceCommand, workspaceRequestBody, WorkspaceWriteError, workspaceWriteFailure } from '@/lib/workspace/write-command'

type JudgePoolUpdate = {
  judge_id?: unknown
  is_default_pool?: unknown
  display_order?: unknown
  status?: unknown
}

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
    const { data: judgePool, error: judgePoolError } = await db
      .from('judges')
      .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, status, is_default_pool, display_order, persona_type')
      .order('is_default_pool', { ascending: false })
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('judge_id', { ascending: true })

    if (judgePoolError) throw judgePoolError

    return NextResponse.json({
      metrics: settings?.evaluation_metrics || [],
      promptTemplate: settings?.evaluation_prompt_template || '',
      visualPromptTemplate: settings?.visual_analysis_prompt_template || '',
      defaultLlmProvider: effectiveLLMProvider(settings?.default_llm_provider),
      guidancePrompt: settings?.guidance_prompt || '',
      activeRubricGroupId: (adminSettings as (typeof adminSettings & { active_rubric_group_id?: string }) | null)?.active_rubric_group_id ?? null,
      judgePool: judgePool || [],
      reviewerEngine: resolveProductionReviewerEngine(),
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

  let committed = false
  try {
    const body = await workspaceRequestBody(request)
    const {
      metrics,
      promptTemplate,
      visualPromptTemplate,
      defaultLlmProvider,
      guidancePrompt,
      judgePool,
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
      if (!Array.isArray(metrics)) return NextResponse.json({ error: 'Metrics must be an array' }, { status: 400 })
      updates.evaluation_metrics = normalizeEvaluationMetrics(metrics)
      const validation = validateMetrics(updates.evaluation_metrics)
      if (!validation.valid) return NextResponse.json({ error: validation.errors.join(', ') }, { status: 400 })
    }

    if (promptTemplate !== undefined) {
      if (typeof promptTemplate !== 'string') return NextResponse.json({ error: 'Instructions must be text' }, { status: 400 })
      updates.evaluation_prompt_template = promptTemplate
    }

    if (visualPromptTemplate !== undefined) {
      if (typeof visualPromptTemplate !== 'string') return NextResponse.json({ error: 'Instructions must be text' }, { status: 400 })
      updates.visual_analysis_prompt_template = visualPromptTemplate
    }

    if (defaultLlmProvider !== undefined) {
      updates.default_llm_provider = defaultLlmProvider
    }

    if (guidancePrompt !== undefined) {
      if (typeof guidancePrompt !== 'string') return NextResponse.json({ error: 'Guidance must be text' }, { status: 400 })
      updates.guidance_prompt = guidancePrompt
    }

    for (const [value, validate] of [
      [promptTemplate, validatePromptTemplate], [visualPromptTemplate, validateVisualPromptTemplate],
    ] as const) {
      if (value === undefined) continue
      if (typeof value !== 'string') return NextResponse.json({ error: 'Instructions must be text' }, { status: 400 })
      const validation = validate(value)
      if (!validation.valid) return NextResponse.json({ error: validation.errors.join(', ') }, { status: 400 })
    }
    if (guidancePrompt !== undefined && typeof guidancePrompt !== 'string') {
      return NextResponse.json({ error: 'Guidance must be text' }, { status: 400 })
    }
    if (judgePool !== undefined && (!Array.isArray(judgePool) || judgePool.some(row => !row || typeof row !== 'object' || Array.isArray(row)))) {
      return NextResponse.json({ error: 'Judge pool must be an array of objects' }, { status: 400 })
    }
    const rows = (judgePool ?? [])
        .map((row: JudgePoolUpdate) => ({
          judge_id: typeof row.judge_id === 'string' ? row.judge_id : '',
          is_default_pool: Boolean(row.is_default_pool),
          display_order: row.display_order != null && Number.isSafeInteger(Number(row.display_order)) ? Number(row.display_order) : null,
          status: row.status === 'archived' ? 'archived' : 'active',
        }))
    if (rows.some((row: { judge_id: string }) => !row.judge_id) || new Set(rows.map((row: { judge_id: string }) => row.judge_id)).size !== rows.length) {
      return NextResponse.json({ error: 'Judge IDs must be present and unique' }, { status: 400 })
    }
    await workspaceCommand(db, 'write_workspace_system_settings', { p_command: { settings: updates, judges: rows } }, 'settings')
    committed = true

    // Fetch updated settings
    const [updatedSettings, updatedAdmin] = await Promise.all([
      getEffectiveEvaluationSettings(undefined, db),
      getAdminEvaluationSettings(db),
    ])
    const { data: updatedJudgePool, error: updatedJudgePoolError } = await db
      .from('judges')
      .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, status, is_default_pool, display_order, persona_type')
      .order('is_default_pool', { ascending: false })
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('judge_id', { ascending: true })

    if (updatedJudgePoolError) throw updatedJudgePoolError

    return NextResponse.json({
      success: true,
      metrics: updatedSettings?.evaluation_metrics,
      promptTemplate: updatedSettings?.evaluation_prompt_template,
      visualPromptTemplate: updatedSettings?.visual_analysis_prompt_template,
      defaultLlmProvider: effectiveLLMProvider(updatedSettings?.default_llm_provider),
      guidancePrompt: updatedSettings?.guidance_prompt || '',
      activeRubricGroupId: (updatedAdmin as (typeof updatedAdmin & { active_rubric_group_id?: string }) | null)?.active_rubric_group_id ?? null,
      judgePool: updatedJudgePool || [],
      reviewerEngine: resolveProductionReviewerEngine(),
    })
  } catch (error) {
    const failure = workspaceWriteFailure(committed ? new WorkspaceWriteError('Settings saved, but refresh failed. Reload settings before retrying.', 503, true) : error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
