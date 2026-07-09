import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'

type RouteParams = { params: Promise<{ id: string }> }
type JudgeAuthoringMode = 'form' | 'prompt'
type CustomJudgeRow = {
  custom_judge_id: string
  name: string | null
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits?: unknown
  authoring_mode?: string | null
  prompt_override?: string | null
  status?: string | null
  is_default_pool?: boolean | null
  display_order?: number | null
  persona_type?: string | null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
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

function traitsObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function stringList(value: unknown, fallback: string[] = ['General']): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : []
  const parsed = raw
    .map((item) => typeof item === 'string' ? item.trim() : '')
    .filter(Boolean)
  return parsed.length > 0 ? parsed : fallback
}

function authoringMode(value: unknown): JudgeAuthoringMode {
  return value === 'prompt' ? 'prompt' : 'form'
}

function buildBehaviorFields(input: {
  body: Record<string, unknown>
  cohortId: string
  existingTraits?: Record<string, unknown>
}) {
  const existingTraits = input.existingTraits ?? {}
  const mode = authoringMode(input.body.authoring_mode ?? existingTraits.authoring_mode)
  const promptOverride = text(input.body.prompt_override)
  const industryFocusInput = text(input.body.industry_focus)
    ? input.body.industry_focus
    : existingTraits.industry_focus ?? input.body.expertise

  if (mode === 'prompt' && !promptOverride) {
    throw new Error('Advanced instructions require evaluator-specific text')
  }

  const existingExamples = Array.isArray(existingTraits.training_examples) ? existingTraits.training_examples : []
  const traits: Record<string, unknown> = {
    ...existingTraits,
    team_cohort_id: input.cohortId,
    training_examples: existingExamples,
    strictness: oneToFive(input.body.strictness ?? existingTraits.strictness),
    risk_tolerance: oneToFive(input.body.risk_tolerance ?? existingTraits.risk_tolerance),
    industry_focus: stringList(industryFocusInput),
    experience_level: oneToFive(input.body.experience_level ?? existingTraits.experience_level),
    authoring_mode: mode,
  }

  if (mode === 'prompt') {
    traits.prompt_override = promptOverride
  } else {
    delete traits.prompt_override
  }

  return {
    traits,
    authoring_mode: mode,
    prompt_override: mode === 'prompt' ? promptOverride : null,
  }
}

function serializeCustomJudge(judge: CustomJudgeRow) {
  const traits = traitsObject(judge.traits)
  return {
    reviewer_id: `custom:${judge.custom_judge_id}`,
    custom_judge_id: judge.custom_judge_id,
    name: judge.name,
    role_label: judge.role_label,
    title: judge.title,
    firm: judge.firm,
    expertise: judge.expertise,
    personality: judge.personality,
    investment_strategy: judge.investment_strategy,
    years_in_vc: judge.years_in_vc,
    strictness: oneToFive(traits.strictness),
    risk_tolerance: oneToFive(traits.risk_tolerance),
    industry_focus: stringList(traits.industry_focus),
    experience_level: oneToFive(traits.experience_level),
    authoring_mode: authoringMode(judge.authoring_mode ?? traits.authoring_mode),
    prompt_override: typeof judge.prompt_override === 'string'
      ? judge.prompt_override
      : typeof traits.prompt_override === 'string'
        ? traits.prompt_override
        : null,
    training_examples: Array.isArray(traits.training_examples) ? traits.training_examples : [],
    status: judge.status,
    is_default_pool: judge.is_default_pool !== false,
    display_order: judge.display_order,
    persona_type: judge.persona_type || 'custom',
    source: 'custom',
  }
}

function customJudgeBelongsToCohort(judge: { traits?: unknown }, cohortId: string): boolean {
  const traits = traitsObject(judge.traits)
  const scopedCohortId = traits.team_cohort_id
  return typeof scopedCohortId !== 'string' || scopedCohortId === cohortId
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [systemResult, customResult] = await Promise.all([
    auth.supabase
      .from('judges')
      .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, current_workload, status, is_default_pool, display_order, persona_type')
      .neq('status', 'archived')
      .eq('is_default_pool', true)
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true }),
    auth.supabase
      .from('custom_judges')
      .select('custom_judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, authoring_mode, prompt_override, status, is_default_pool, display_order, persona_type, updated_at')
      .eq('owner_user_id', auth.user.id)
      .neq('status', 'archived')
      .eq('is_default_pool', true)
      .order('is_default_pool', { ascending: false })
      .order('display_order', { ascending: true, nullsFirst: false })
      .order('updated_at', { ascending: false }),
  ])

  if (systemResult.error) return NextResponse.json({ error: systemResult.error.message }, { status: 500 })
  if (customResult.error) return NextResponse.json({ error: customResult.error.message }, { status: 500 })

  const customJudges = (customResult.data || []).filter((judge) => customJudgeBelongsToCohort(judge, id))

  return NextResponse.json({
    data: [
      ...customJudges.map((judge) => serializeCustomJudge(judge as CustomJudgeRow)),
      ...(systemResult.data || []).map((judge) => ({
        reviewer_id: judge.judge_id,
        name: judge.name,
        role_label: judge.role_label,
        title: judge.title,
        firm: judge.firm,
        expertise: judge.expertise,
        personality: judge.personality,
        investment_strategy: judge.investment_strategy,
        years_in_vc: judge.years_in_vc,
        is_default_pool: judge.is_default_pool,
        display_order: judge.display_order,
        persona_type: judge.persona_type || 'synthetic',
        source: 'system',
      })),
    ],
  })
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const name = text(body.name)
  if (!name) return NextResponse.json({ error: 'Evaluator name is required' }, { status: 400 })
  let behaviorFields: ReturnType<typeof buildBehaviorFields>
  try {
    behaviorFields = buildBehaviorFields({ body, cohortId: id })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid evaluator behavior' }, { status: 400 })
  }

  const { data, error } = await auth.supabase
    .from('custom_judges')
    .insert({
      owner_user_id: auth.user.id,
      source_judge_id: text(body.source_judge_id),
      name,
      role_label: text(body.role_label),
      title: text(body.title),
      firm: text(body.firm),
      expertise: text(body.expertise),
      personality: text(body.personality),
      investment_strategy: text(body.investment_strategy),
      years_in_vc: integer(body.years_in_vc),
      traits: behaviorFields.traits,
      authoring_mode: behaviorFields.authoring_mode,
      prompt_override: behaviorFields.prompt_override,
      is_default_pool: true,
      status: 'active',
      display_order: integer(body.display_order),
      persona_type: 'custom',
    })
    .select('custom_judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, authoring_mode, prompt_override, status, is_default_pool, display_order, persona_type')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({
    evaluator: serializeCustomJudge(data as CustomJudgeRow),
  }, { status: 201 })
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const action = text(body.action) || 'add_training_example'
  const customJudgeId = text(body.custom_judge_id)
  if (!customJudgeId) return NextResponse.json({ error: 'custom_judge_id is required' }, { status: 400 })

  const { data: judge, error: judgeError } = await auth.supabase
    .from('custom_judges')
    .select('custom_judge_id, traits')
    .eq('custom_judge_id', customJudgeId)
    .eq('owner_user_id', auth.user.id)
    .maybeSingle()

  if (judgeError) return NextResponse.json({ error: judgeError.message }, { status: 500 })
  if (!judge) return NextResponse.json({ error: 'Custom evaluator not found' }, { status: 404 })
  if (!customJudgeBelongsToCohort(judge, id)) {
    return NextResponse.json({ error: 'Custom evaluator not found' }, { status: 404 })
  }

  const traits = traitsObject(judge.traits)
  const currentExamples = Array.isArray(traits.training_examples) ? traits.training_examples : []

  if (action === 'archive') {
    const { error } = await auth.supabase
      .from('custom_judges')
      .update({ status: 'archived', is_default_pool: false, updated_at: new Date().toISOString() })
      .eq('custom_judge_id', customJudgeId)
      .eq('owner_user_id', auth.user.id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'update_profile') {
    const name = text(body.name)
    if (!name) return NextResponse.json({ error: 'Evaluator name is required' }, { status: 400 })
    let behaviorFields: ReturnType<typeof buildBehaviorFields>
    try {
      behaviorFields = buildBehaviorFields({ body, cohortId: id, existingTraits: traits })
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid evaluator behavior' }, { status: 400 })
    }

    const updates: Record<string, unknown> = {
      name,
      role_label: text(body.role_label),
      title: text(body.title),
      firm: text(body.firm),
      expertise: text(body.expertise),
      personality: text(body.personality),
      investment_strategy: text(body.investment_strategy),
      years_in_vc: integer(body.years_in_vc),
      traits: behaviorFields.traits,
      authoring_mode: behaviorFields.authoring_mode,
      prompt_override: behaviorFields.prompt_override,
      updated_at: new Date().toISOString(),
    }
    const sourceJudgeId = text(body.source_judge_id)
    if (sourceJudgeId) updates.source_judge_id = sourceJudgeId

    const { data, error } = await auth.supabase
      .from('custom_judges')
      .update(updates)
      .eq('custom_judge_id', customJudgeId)
      .eq('owner_user_id', auth.user.id)
      .select('custom_judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, authoring_mode, prompt_override, status, is_default_pool, display_order, persona_type')
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({
      evaluator: serializeCustomJudge(data as CustomJudgeRow),
    })
  }

  if (action === 'remove_training_example') {
    const exampleId = text(body.example_id)
    if (!exampleId) return NextResponse.json({ error: 'example_id is required' }, { status: 400 })

    const { data, error } = await auth.supabase
      .from('custom_judges')
      .update({
        traits: {
          ...traits,
          training_examples: currentExamples.filter((example) => {
            if (!example || typeof example !== 'object') return true
            return (example as { id?: string }).id !== exampleId
          }),
        },
        updated_at: new Date().toISOString(),
      })
      .eq('custom_judge_id', customJudgeId)
      .eq('owner_user_id', auth.user.id)
      .select('custom_judge_id, traits')
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({
      custom_judge_id: data.custom_judge_id,
      training_examples: (data.traits as { training_examples?: unknown[] } | null)?.training_examples ?? [],
    })
  }

  const title = text(body.title)
  if (!title) return NextResponse.json({ error: 'Example title is required' }, { status: 400 })

  if (currentExamples.length >= 5) {
    return NextResponse.json({ error: 'Training examples are limited to 5 per evaluator' }, { status: 400 })
  }

  const nextExample = {
    id: crypto.randomUUID(),
    title,
    url: text(body.url),
    industry: text(body.industry),
    score: text(body.score),
    notes: text(body.notes),
    created_at: new Date().toISOString(),
  }

  const { data, error } = await auth.supabase
    .from('custom_judges')
    .update({
      traits: {
        ...traits,
        training_examples: [...currentExamples, nextExample],
      },
      updated_at: new Date().toISOString(),
    })
    .eq('custom_judge_id', customJudgeId)
    .eq('owner_user_id', auth.user.id)
    .select('custom_judge_id, traits')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({
    custom_judge_id: data.custom_judge_id,
    training_examples: (data.traits as { training_examples?: unknown[] } | null)?.training_examples ?? [],
  })
}
