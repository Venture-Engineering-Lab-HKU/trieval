import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/cohort-utils'

type RouteParams = { params: Promise<{ id: string }> }

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function integer(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
}

function customJudgeBelongsToCohort(judge: { traits?: unknown }, cohortId: string): boolean {
  const traits = judge.traits && typeof judge.traits === 'object' ? judge.traits as Record<string, unknown> : {}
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
      .select('judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, current_workload')
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true }),
    auth.supabase
      .from('custom_judges')
      .select('custom_judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, status, updated_at')
      .eq('owner_user_id', auth.user.id)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false }),
  ])

  if (systemResult.error) return NextResponse.json({ error: systemResult.error.message }, { status: 500 })
  if (customResult.error) return NextResponse.json({ error: customResult.error.message }, { status: 500 })

  const customJudges = (customResult.data || []).filter((judge) => customJudgeBelongsToCohort(judge, id))

  return NextResponse.json({
    data: [
      ...customJudges.map((judge) => ({
        reviewer_id: `custom:${judge.custom_judge_id}`,
        custom_judge_id: judge.custom_judge_id,
        name: judge.name,
        title: judge.title,
        firm: judge.firm,
        expertise: judge.expertise,
        personality: judge.personality,
        investment_strategy: judge.investment_strategy,
        years_in_vc: judge.years_in_vc,
        training_examples: (judge.traits as { training_examples?: unknown[] } | null)?.training_examples ?? [],
        status: judge.status,
        source: 'custom',
      })),
      ...(systemResult.data || []).map((judge) => ({
        reviewer_id: judge.judge_id,
        name: judge.name,
        title: judge.title,
        firm: judge.firm,
        expertise: judge.expertise,
        personality: judge.personality,
        investment_strategy: judge.investment_strategy,
        years_in_vc: judge.years_in_vc,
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

  const { data, error } = await auth.supabase
    .from('custom_judges')
    .insert({
      owner_user_id: auth.user.id,
      source_judge_id: text(body.source_judge_id),
      name,
      title: text(body.title),
      firm: text(body.firm),
      expertise: text(body.expertise),
      personality: text(body.personality),
      investment_strategy: text(body.investment_strategy),
      years_in_vc: integer(body.years_in_vc),
      traits: {
        team_cohort_id: id,
        training_examples: [],
      },
      is_default_pool: true,
      status: 'active',
    })
    .select('custom_judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, status')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({
    evaluator: {
      reviewer_id: `custom:${data.custom_judge_id}`,
      ...data,
      source: 'custom',
    },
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

  const traits = (judge.traits && typeof judge.traits === 'object' ? judge.traits : {}) as Record<string, unknown>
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

    const updates: Record<string, unknown> = {
      name,
      title: text(body.title),
      firm: text(body.firm),
      expertise: text(body.expertise),
      personality: text(body.personality),
      investment_strategy: text(body.investment_strategy),
      years_in_vc: integer(body.years_in_vc),
      updated_at: new Date().toISOString(),
    }
    const sourceJudgeId = text(body.source_judge_id)
    if (sourceJudgeId) updates.source_judge_id = sourceJudgeId

    const { data, error } = await auth.supabase
      .from('custom_judges')
      .update(updates)
      .eq('custom_judge_id', customJudgeId)
      .eq('owner_user_id', auth.user.id)
      .select('custom_judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, traits, status')
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({
      evaluator: {
        reviewer_id: `custom:${data.custom_judge_id}`,
        custom_judge_id: data.custom_judge_id,
        name: data.name,
        title: data.title,
        firm: data.firm,
        expertise: data.expertise,
        personality: data.personality,
        investment_strategy: data.investment_strategy,
        years_in_vc: data.years_in_vc,
        training_examples: (data.traits as { training_examples?: unknown[] } | null)?.training_examples ?? [],
        status: data.status,
        source: 'custom',
      },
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
