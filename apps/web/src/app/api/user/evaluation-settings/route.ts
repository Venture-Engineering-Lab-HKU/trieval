import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import {
  createOrUpdateCustomJudge,
  createPromptVersion,
  createRubricVersion,
  listUserEvaluationConfiguration,
  SYSTEM_PROMPT_ID,
  SYSTEM_RUBRIC_ID,
  updatePromptVersion,
  updateRubricVersion,
  upsertGlobalPreferences,
} from '@/lib/profiles/user-evaluation-config'
import type { EvaluationMetric } from '@/lib/types'

function asMetrics(value: unknown): EvaluationMetric[] {
  return Array.isArray(value) ? (value as EvaluationMetric[]) : []
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  try {
    const config = await listUserEvaluationConfiguration({
      db: auth.supabase,
      ownerUserId: auth.user.id,
    })

    return NextResponse.json(config)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load evaluation setup'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()
    const resource = body?.resource
    const action = body?.action

    if (resource === 'preferences') {
      await upsertGlobalPreferences({
        db: auth.supabase,
        ownerUserId: auth.user.id,
        updates: {
          default_rubric_version_id: body.default_rubric_version_id || null,
          default_prompt_version_id: body.default_prompt_version_id || null,
          advanced_research_default: Boolean(body.advanced_research_default),
          reviewer_selection_default: body.reviewer_selection_default === 'manual' ? 'manual' : 'random',
          default_system_judge_ids: strings(body.default_system_judge_ids),
          default_custom_judge_ids: strings(body.default_custom_judge_ids),
          avoid_previous_judges_default: Boolean(body.avoid_previous_judges_default),
        },
      })
      return NextResponse.json({ ok: true })
    }

    if (resource === 'rubric') {
      if (action === 'archive') {
        const id = typeof body.id === 'string' ? body.id : ''
        if (!id || id === SYSTEM_RUBRIC_ID) {
          return NextResponse.json({ error: 'This rubric cannot be archived' }, { status: 400 })
        }
        const { error } = await auth.supabase
          .from('evaluation_rubric_versions')
          .update({ status: 'archived', is_default: false })
          .eq('owner_user_id', auth.user.id)
          .eq('rubric_version_id', id)
        if (error) throw new Error(error.message)
        return NextResponse.json({ ok: true })
      }

      if (action === 'duplicate-default') {
        const config = await listUserEvaluationConfiguration({
          db: auth.supabase,
          ownerUserId: auth.user.id,
        })
        const system = config.rubrics.find((rubric) => rubric.rubric_version_id === SYSTEM_RUBRIC_ID)
        if (!system) throw new Error('System rubric is unavailable')
        await createRubricVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: 'My rubric',
          description: 'Customized from the system default.',
          metrics: system.metrics,
          rejectionReasons: system.rejection_reasons,
          makeDefault: true,
        })
        return NextResponse.json({ ok: true })
      }

      const id = typeof body.id === 'string' ? body.id : ''
      if (id && id !== SYSTEM_RUBRIC_ID) {
        await updateRubricVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          id,
          name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Untitled rubric',
          description: typeof body.description === 'string' ? body.description : null,
          metrics: asMetrics(body.metrics),
          rejectionReasons: strings(body.rejection_reasons),
          isDefault: Boolean(body.is_default),
        })
      } else {
        await createRubricVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Untitled rubric',
          description: typeof body.description === 'string' ? body.description : null,
          metrics: asMetrics(body.metrics),
          rejectionReasons: strings(body.rejection_reasons),
          makeDefault: Boolean(body.is_default),
        })
      }
      return NextResponse.json({ ok: true })
    }

    if (resource === 'prompt') {
      if (action === 'archive') {
        const id = typeof body.id === 'string' ? body.id : ''
        if (!id || id === SYSTEM_PROMPT_ID) {
          return NextResponse.json({ error: 'This prompt cannot be archived' }, { status: 400 })
        }
        const { error } = await auth.supabase
          .from('evaluation_prompt_versions')
          .update({ status: 'archived', is_default: false })
          .eq('owner_user_id', auth.user.id)
          .eq('prompt_version_id', id)
        if (error) throw new Error(error.message)
        return NextResponse.json({ ok: true })
      }

      if (action === 'duplicate-default') {
        const config = await listUserEvaluationConfiguration({
          db: auth.supabase,
          ownerUserId: auth.user.id,
        })
        const system = config.prompts.find((prompt) => prompt.prompt_version_id === SYSTEM_PROMPT_ID)
        if (!system) throw new Error('System prompt is unavailable')
        await createPromptVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: 'My prompt',
          description: 'Customized from the system default.',
          promptTemplate: system.prompt_template,
          visualPromptTemplate: system.visual_prompt_template,
          guidancePrompt: system.guidance_prompt,
          makeDefault: true,
        })
        return NextResponse.json({ ok: true })
      }

      const id = typeof body.id === 'string' ? body.id : ''
      if (id && id !== SYSTEM_PROMPT_ID) {
        await updatePromptVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          id,
          name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Untitled prompt',
          description: typeof body.description === 'string' ? body.description : null,
          promptTemplate: typeof body.prompt_template === 'string' ? body.prompt_template : '',
          visualPromptTemplate: typeof body.visual_prompt_template === 'string' ? body.visual_prompt_template : null,
          guidancePrompt: typeof body.guidance_prompt === 'string' ? body.guidance_prompt : '',
          isDefault: Boolean(body.is_default),
        })
      } else {
        await createPromptVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Untitled prompt',
          description: typeof body.description === 'string' ? body.description : null,
          promptTemplate: typeof body.prompt_template === 'string' ? body.prompt_template : '',
          visualPromptTemplate: typeof body.visual_prompt_template === 'string' ? body.visual_prompt_template : null,
          guidancePrompt: typeof body.guidance_prompt === 'string' ? body.guidance_prompt : '',
          makeDefault: Boolean(body.is_default),
        })
      }
      return NextResponse.json({ ok: true })
    }

    if (resource === 'judge') {
      if (action === 'archive') {
        const id = typeof body.id === 'string' ? body.id : ''
        const { error } = await auth.supabase
          .from('custom_judges')
          .update({ status: 'archived', is_default_pool: false })
          .eq('owner_user_id', auth.user.id)
          .eq('custom_judge_id', id)
        if (error) throw new Error(error.message)
        return NextResponse.json({ ok: true })
      }

      await createOrUpdateCustomJudge({
        db: auth.supabase,
        ownerUserId: auth.user.id,
        id: typeof body.id === 'string' ? body.id : undefined,
        judge: body.judge || {},
      })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Unsupported settings request' }, { status: 400 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to save evaluation setup'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
