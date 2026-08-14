import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole } from '@/lib/server-auth'
import {
  listEvaluationProfiles,
  SYSTEM_EVALUATION_PROFILE_ID,
} from '@/lib/profiles/evaluation-profiles'
import {
  createPromptVersion,
  createRubricVersion,
  listUserEvaluationConfiguration,
  updatePromptVersion,
  updateRubricVersion,
} from '@/lib/profiles/user-evaluation-config'
import type { EvaluationMetric, EvaluationProfile as AppEvaluationProfile } from '@/lib/types'
import {
  judgeToStandardProfileJudge,
  normalizeStandardProfileConfig,
  toStandardEvaluationProfile,
} from '@/lib/evaluation-agent/standard-profile'

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function metrics(value: unknown): EvaluationMetric[] {
  return Array.isArray(value) ? value as EvaluationMetric[] : []
}

function integer(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
}

function oneToFive(value: unknown, fallback = 3): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(5, Math.max(1, Math.round(parsed)))
}

function stringList(value: unknown, fallback: string[] = ['General']): string[] {
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : []
  const parsed = source
    .map((item) => typeof item === 'string' ? item.trim() : '')
    .filter(Boolean)
  return parsed.length > 0 ? parsed : fallback
}

function nullableUuid(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (value === SYSTEM_EVALUATION_PROFILE_ID) return null
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null
}

function officialJudgeId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return /^J10[1-9]$|^J110$/.test(value) ? value : null
}

function judgeDrafts(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(object(item)))
    : []
}

function profileStandardDefinition(input: {
  profile: AppEvaluationProfile
  rubrics: Array<{ rubric_version_id: string; name: string; description?: string | null; metrics: EvaluationMetric[]; rejection_reasons?: string[] }>
  prompts: Array<{ prompt_version_id: string; name: string; description?: string | null; prompt_template: string; visual_prompt_template?: string | null; guidance_prompt?: string | null }>
  systemJudges: Array<Record<string, unknown>>
  customJudges: Array<Record<string, unknown>>
}) {
  const systemRubric = input.rubrics.find((item) => item.rubric_version_id === 'system-default-rubric') || input.rubrics[0]
  const systemPrompt = input.prompts.find((item) => item.prompt_version_id === 'system-default-prompt') || input.prompts[0]
  const rubric = input.rubrics.find((item) => item.rubric_version_id === input.profile.rubric_version_id) || systemRubric
  const prompt = input.prompts.find((item) => item.prompt_version_id === input.profile.prompt_version_id) || systemPrompt
  const customIds = new Set((input.profile.default_custom_judge_ids || []).map((id) => id.replace(/^custom:/, '')))
  const systemIds = new Set(input.profile.default_system_judge_ids || [])
  const rawJudges = input.profile.source_type === 'system'
    ? input.systemJudges
    : input.customJudges.filter((judge) => (
      judge.evaluation_profile_id === input.profile.profile_id ||
      (typeof judge.custom_judge_id === 'string' && customIds.has(judge.custom_judge_id))
    ))
  const judges = rawJudges
    .filter((judge) => input.profile.source_type === 'system' && systemIds.size > 0 ? systemIds.has(String(judge.judge_id)) : true)
    .map((judge, index) => judgeToStandardProfileJudge({
      judge_id: input.profile.source_type === 'system'
        ? String(judge.judge_id)
        : `custom:${String(judge.custom_judge_id)}`,
      name: String(judge.name || `Judge ${index + 1}`),
      role_label: typeof judge.role_label === 'string' ? judge.role_label : undefined,
      title: typeof judge.title === 'string' ? judge.title : undefined,
      firm: typeof judge.firm === 'string' ? judge.firm : undefined,
      expertise: typeof judge.expertise === 'string' ? judge.expertise : undefined,
      personality: typeof judge.personality === 'string' ? judge.personality : undefined,
      investment_strategy: typeof judge.investment_strategy === 'string' ? judge.investment_strategy : undefined,
      years_in_vc: typeof judge.years_in_vc === 'number' ? judge.years_in_vc : undefined,
      traits: {
        strictness: typeof (judge.traits as { strictness?: unknown } | undefined)?.strictness === 'number'
          ? (judge.traits as { strictness: number }).strictness : 3,
        risk_tolerance: typeof (judge.traits as { risk_tolerance?: unknown } | undefined)?.risk_tolerance === 'number'
          ? (judge.traits as { risk_tolerance: number }).risk_tolerance : 3,
        experience_level: typeof (judge.traits as { experience_level?: unknown } | undefined)?.experience_level === 'number'
          ? (judge.traits as { experience_level: number }).experience_level : 3,
        industry_focus: Array.isArray((judge.traits as { industry_focus?: unknown[] } | undefined)?.industry_focus)
          ? (judge.traits as { industry_focus: string[] }).industry_focus : [],
      },
    }, index))

  return toStandardEvaluationProfile({
    profile: input.profile,
    metrics: rubric?.metrics || [],
    judges: judges.map((judge) => ({
      judge_id: judge.judge_id,
      name: judge.name,
      role_label: judge.role_label,
      title: judge.title,
      firm: judge.firm,
      expertise: judge.expertise,
      personality: judge.personality,
      investment_strategy: judge.investment_strategy,
      years_in_vc: Number(judge.years_experience) || undefined,
      current_workload: 0,
      traits: {
        strictness: judge.strictness,
        risk_tolerance: judge.risk_tolerance,
        experience_level: judge.experience_level,
        industry_focus: judge.industry_focus.split(',').map((item) => item.trim()).filter(Boolean),
        authoring_mode: judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
        prompt_override: judge.prompt_override,
      },
    })),
    rubric,
    prompt,
    config: input.profile.profile_config,
  })
}

async function saveProfileJudgeGroup(input: {
  db: SupabaseClient
  ownerUserId: string
  profileId: string
  judges: Record<string, unknown>[]
}): Promise<string[]> {
  if (input.judges.length < 3) {
    throw new Error('A profile judge group must have at least 3 judges')
  }

  const { data: existingRows, error: readError } = await input.db
    .from('custom_judges')
    .select('custom_judge_id')
    .eq('owner_user_id', input.ownerUserId)
    .eq('evaluation_profile_id', input.profileId)
    .neq('status', 'archived')

  if (readError) throw new Error(readError.message)

  const existingIds = new Set((existingRows || []).map((row: { custom_judge_id: string }) => row.custom_judge_id))
  const savedIds: string[] = []

  for (const [index, judge] of input.judges.entries()) {
    const name = text(judge.name)
    if (!name) throw new Error(`Judge ${index + 1} needs a name`)

    const authoringMode = judge.authoring_mode === 'prompt' ? 'prompt' : 'form'
    const promptOverride = text(judge.prompt_override) || null
    if (authoringMode === 'prompt' && !promptOverride) {
      throw new Error(`Judge ${index + 1} advanced instructions are empty`)
    }

    const traits: Record<string, unknown> = {
      evaluation_profile_id: input.profileId,
      strictness: oneToFive(judge.strictness),
      risk_tolerance: oneToFive(judge.risk_tolerance),
      experience_level: oneToFive(judge.experience_level),
      industry_focus: stringList(judge.industry_focus ?? judge.expertise),
      authoring_mode: authoringMode,
      training_examples: [],
    }

    if (promptOverride) traits.prompt_override = promptOverride

    const row = {
      owner_user_id: input.ownerUserId,
      team_id: null,
      evaluation_profile_id: input.profileId,
      source_judge_id: officialJudgeId(judge.source_judge_id),
      name,
      role_label: text(judge.role_label) || null,
      title: text(judge.title) || null,
      firm: text(judge.firm) || null,
      expertise: text(judge.expertise) || null,
      personality: text(judge.personality) || null,
      investment_strategy: text(judge.investment_strategy) || null,
      years_in_vc: integer(judge.years_in_vc),
      traits,
      authoring_mode: authoringMode,
      prompt_override: promptOverride,
      status: 'active',
      is_default_pool: false,
      display_order: index + 1,
      persona_type: 'custom',
    }

    const existingId = nullableUuid(judge.custom_judge_id)
    if (existingId && existingIds.has(existingId)) {
      const { data, error } = await input.db
        .from('custom_judges')
        .update(row)
        .eq('owner_user_id', input.ownerUserId)
        .eq('evaluation_profile_id', input.profileId)
        .eq('custom_judge_id', existingId)
        .select('custom_judge_id')
        .single()
      if (error) throw new Error(error.message)
      savedIds.push(data.custom_judge_id)
      continue
    }

    const { data, error } = await input.db
      .from('custom_judges')
      .insert(row)
      .select('custom_judge_id')
      .single()
    if (error) throw new Error(error.message)
    savedIds.push(data.custom_judge_id)
  }

  const keepIds = new Set(savedIds)
  const idsToArchive = Array.from(existingIds).filter((id) => !keepIds.has(id))
  if (idsToArchive.length > 0) {
    const { error } = await input.db
      .from('custom_judges')
      .update({ status: 'archived', is_default_pool: false })
      .eq('owner_user_id', input.ownerUserId)
      .eq('evaluation_profile_id', input.profileId)
      .in('custom_judge_id', idsToArchive)
    if (error) throw new Error(error.message)
  }

  return savedIds
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const [profiles, config] = await Promise.all([
      listEvaluationProfiles({ db: auth.supabase, ownerUserId: auth.user.id }),
      listUserEvaluationConfiguration({ db: auth.supabase, ownerUserId: auth.user.id }),
    ])

    return NextResponse.json({
      profiles,
      rubrics: config.rubrics,
      prompts: config.prompts,
      systemJudges: config.systemJudges,
      customJudges: config.customJudges,
      standardProfiles: profiles.map((profile) => profileStandardDefinition({
        profile: profile as unknown as AppEvaluationProfile,
        rubrics: config.rubrics,
        prompts: config.prompts,
        systemJudges: config.systemJudges as Array<Record<string, unknown>>,
        customJudges: config.customJudges as Array<Record<string, unknown>>,
      })),
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load profiles' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => ({}))
    const action = body?.action

    if (action === 'archive') {
      const id = nullableUuid(body.profile_id)
      if (!id) return NextResponse.json({ error: 'Profile id is required' }, { status: 400 })
      const { error } = await auth.supabase
        .from('evaluation_profiles')
        .update({ status: 'archived', is_default: false })
        .eq('owner_user_id', auth.user.id)
        .eq('profile_id', id)
      if (error) throw new Error(error.message)
      const { error: judgeError } = await auth.supabase
        .from('custom_judges')
        .update({ status: 'archived', is_default_pool: false })
        .eq('owner_user_id', auth.user.id)
        .eq('evaluation_profile_id', id)
      if (judgeError) throw new Error(judgeError.message)
      return NextResponse.json({ ok: true })
    }

    if (action === 'delete') {
      const id = nullableUuid(body.profile_id)
      if (!id) return NextResponse.json({ error: 'Profile id is required' }, { status: 400 })

      const { error: judgeError } = await auth.supabase
        .from('custom_judges')
        .delete()
        .eq('owner_user_id', auth.user.id)
        .eq('evaluation_profile_id', id)
      if (judgeError) throw new Error(judgeError.message)

      const { error } = await auth.supabase
        .from('evaluation_profiles')
        .delete()
        .eq('owner_user_id', auth.user.id)
        .eq('profile_id', id)
      if (error) throw new Error(error.message)

      return NextResponse.json({ ok: true })
    }

    const id = nullableUuid(body.profile_id)
    const profileJudgeGroup = judgeDrafts(body.judge_group)
    const makeDefault = Boolean(body.is_default)
    if (makeDefault) {
      const { error } = await auth.supabase
        .from('evaluation_profiles')
        .update({ is_default: false })
        .eq('owner_user_id', auth.user.id)
      if (error) throw new Error(error.message)
    }

    let rubricVersionId = nullableUuid(body.rubric_version_id)
    const rubricPayload = object(body.rubric)
    if (rubricPayload) {
      const rubricId = nullableUuid(rubricPayload.id ?? body.rubric_version_id)
      const rubricName = text(rubricPayload.name, `${text(body.name, 'Evaluation profile')} rubric`)
      const rubricDescription = text(rubricPayload.description) || null
      const rubricMetrics = metrics(rubricPayload.metrics)
      const rejectionReasons = strings(rubricPayload.rejection_reasons)

      if (rubricId) {
        await updateRubricVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          id: rubricId,
          name: rubricName,
          description: rubricDescription,
          metrics: rubricMetrics,
          rejectionReasons,
        })
        rubricVersionId = rubricId
      } else {
        const created = await createRubricVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: rubricName,
          description: rubricDescription,
          metrics: rubricMetrics,
          rejectionReasons,
        })
        rubricVersionId = created.rubric_version_id
      }
    }

    let promptVersionId = nullableUuid(body.prompt_version_id)
    const promptPayload = object(body.prompt)
    if (promptPayload) {
      const promptId = nullableUuid(promptPayload.id ?? body.prompt_version_id)
      const promptName = text(promptPayload.name, `${text(body.name, 'Evaluation profile')} instructions`)
      const promptDescription = text(promptPayload.description) || null
      const promptTemplate = typeof promptPayload.prompt_template === 'string' ? promptPayload.prompt_template : ''
      const visualPromptTemplate = typeof promptPayload.visual_prompt_template === 'string'
        ? promptPayload.visual_prompt_template
        : null
      const guidancePrompt = typeof promptPayload.guidance_prompt === 'string' ? promptPayload.guidance_prompt : ''

      if (promptId) {
        await updatePromptVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          id: promptId,
          name: promptName,
          description: promptDescription,
          promptTemplate,
          visualPromptTemplate,
          guidancePrompt,
        })
        promptVersionId = promptId
      } else {
        const created = await createPromptVersion({
          db: auth.supabase,
          ownerUserId: auth.user.id,
          name: promptName,
          description: promptDescription,
          promptTemplate,
          visualPromptTemplate,
          guidancePrompt,
        })
        promptVersionId = created.prompt_version_id
      }
    }

    const row = {
      owner_user_id: auth.user.id,
      name: typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : action === 'duplicate-system' ? 'Startup Event Admission copy' : 'Untitled profile',
      description: typeof body.description === 'string' ? body.description.trim() || null : null,
      purpose: typeof body.purpose === 'string'
        ? body.purpose.trim() || null
        : action === 'duplicate-system' ? 'Evaluate startup pitch decks.' : null,
      rubric_version_id: rubricVersionId,
      prompt_version_id: promptVersionId,
      judge_selection: profileJudgeGroup.length > 0
        ? profileJudgeGroup.length > 3 ? 'random' : 'manual'
        : body.judge_selection === 'manual' ? 'manual' : 'random',
      default_system_judge_ids: profileJudgeGroup.length > 0 ? [] : strings(body.default_system_judge_ids),
      default_custom_judge_ids: profileJudgeGroup.length > 0
        ? []
        : strings(body.default_custom_judge_ids).map((judgeId) => judgeId.replace(/^custom:/, '')),
      status: 'active',
      is_default: makeDefault,
      source_profile_id: nullableUuid(body.source_profile_id),
      profile_config: normalizeStandardProfileConfig(body.profile_config),
    }

    const query = id
      ? auth.supabase
          .from('evaluation_profiles')
          .update(row)
          .eq('owner_user_id', auth.user.id)
          .eq('profile_id', id)
      : auth.supabase
          .from('evaluation_profiles')
          .insert(row)

    const { data, error } = await query.select('*').single()
    if (error) throw new Error(error.message)

    if (profileJudgeGroup.length > 0) {
      const customJudgeIds = await saveProfileJudgeGroup({
        db: auth.supabase,
        ownerUserId: auth.user.id,
        profileId: data.profile_id,
        judges: profileJudgeGroup,
      })

      const { data: updatedProfile, error: updateError } = await auth.supabase
        .from('evaluation_profiles')
        .update({
          judge_selection: customJudgeIds.length > 3 ? 'random' : 'manual',
          default_system_judge_ids: [],
          default_custom_judge_ids: customJudgeIds,
        })
        .eq('owner_user_id', auth.user.id)
        .eq('profile_id', data.profile_id)
        .select('*')
        .single()

      if (updateError) throw new Error(updateError.message)
      return NextResponse.json({ profile: updatedProfile })
    }

    return NextResponse.json({ profile: data })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save profile' },
      { status: 500 }
    )
  }
}
