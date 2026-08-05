import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { calculateWeightedScore } from '@/lib/evaluation/prompt-generator'
import { getDefaultSettings, getEffectiveCohortEvaluationSettings } from '@/lib/profiles/settings-manager'

function parseMetricScore(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

async function resolveAssignment(
  db: SupabaseClient,
  assignmentId: string,
  evaluatorUserId: string
) {
  const { data: assignment, error } = await db
    .from('assignments')
    .select(`
      assignment_id,
      deck_id,
      assignment_type,
      status,
      evaluator_user_id,
      decks (
        deck_id,
        team_id,
        cohort_id,
        version,
        branch_name,
        branch_order,
        status,
        file_url,
        content_type,
        source_type,
        requested_evaluation_mode,
        teams (
          team_name
        )
      )
    `)
    .eq('assignment_id', assignmentId)
    .eq('assignment_type', 'human')
    .eq('evaluator_user_id', evaluatorUserId)
    .single()

  if (error || !assignment) {
    return { assignment: null, error: 'Assignment not found' }
  }

  return { assignment, error: null }
}

/**
 * GET /api/user/review-assignments/:id
 * Fetch assignment details and team metric config for manual scoring.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const settingsDb = createServiceRoleClient() || db

  try {
    const { id } = await params
    const { assignment, error } = await resolveAssignment(db, id, auth.user.id)
    if (error || !assignment) {
      return NextResponse.json({ error: error || 'Assignment not found' }, { status: 404 })
    }

    const deck = Array.isArray(assignment.decks) ? assignment.decks[0] : assignment.decks
    if (!deck?.team_id) {
      return NextResponse.json({ error: 'Team not found for assignment' }, { status: 404 })
    }

    const metrics = deck.cohort_id
      ? (await getEffectiveCohortEvaluationSettings(deck.cohort_id, settingsDb)).evaluation_metrics
      : getDefaultSettings().evaluation_metrics

    const { data: existingEvaluation } = await db
      .from('evaluations')
      .select(`
        evaluation_id,
        overall_score,
        pass_fail,
        recommend_vote,
        criterion_scores,
        feedback_pros,
        feedback_cons,
        feedback_recommendations,
        created_at
      `)
      .eq('assignment_id', id)
      .maybeSingle()

    const { data: draft } = await db
      .from('human_evaluation_drafts')
      .select('criterion_scores, feedback_pros, feedback_cons, feedback_recommendations, pass_fail, duration_sec, updated_at')
      .eq('assignment_id', id)
      .eq('evaluator_user_id', auth.user.id)
      .maybeSingle()

    let peerEvaluations: unknown[] = []
    if (existingEvaluation && assignment.deck_id) {
      const { data } = await db
        .from('evaluations')
        .select(`
          evaluation_id,
          overall_score,
          pass_fail,
          criterion_scores,
          feedback_pros,
          feedback_cons,
          feedback_recommendations,
          submitted_at,
          evaluator_user_id,
          assignments!inner(deck_id, assignment_type)
        `)
        .eq('assignments.deck_id', assignment.deck_id)
        .eq('assignments.assignment_type', 'human')
        .neq('assignment_id', id)
        .order('submitted_at', { ascending: false })

      peerEvaluations = data || []
    }

    return NextResponse.json({
      assignment,
      metrics,
      existingEvaluation: existingEvaluation || null,
      draft: draft || null,
      peerEvaluations,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch assignment details' }, { status: 500 })
  }
}

/**
 * POST /api/user/review-assignments/:id
 * Submit manual evaluation for assigned deck.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const settingsDb = createServiceRoleClient() || db

  try {
    const { id } = await params
    const { assignment, error } = await resolveAssignment(db, id, auth.user.id)
    if (error || !assignment) {
      return NextResponse.json({ error: error || 'Assignment not found' }, { status: 404 })
    }

    const body = await request.json()
    const draftOnly = Boolean(body?.draft)

    const existing = await db
      .from('evaluations')
      .select('evaluation_id')
      .eq('assignment_id', id)
      .maybeSingle()

    const deck = Array.isArray(assignment.decks) ? assignment.decks[0] : assignment.decks
    if (!deck?.team_id) {
      return NextResponse.json({ error: 'Team not found for assignment' }, { status: 404 })
    }

    const {
      criterion_scores,
      feedback_pros,
      feedback_cons,
      feedback_recommendations,
      pass_fail,
      recommend_vote,
      duration_sec,
    }: {
      criterion_scores?: Record<string, unknown>
      feedback_pros?: string
      feedback_cons?: string
      feedback_recommendations?: string
      pass_fail?: boolean
      recommend_vote?: 'Y' | 'N'
      duration_sec?: number
    } = body

    if (!criterion_scores || typeof criterion_scores !== 'object') {
      return NextResponse.json({ error: 'criterion_scores is required' }, { status: 400 })
    }

    if (draftOnly) {
      const { error: draftError } = await db
        .from('human_evaluation_drafts')
        .upsert(
          {
            assignment_id: id,
            evaluator_user_id: auth.user.id,
            criterion_scores,
            feedback_pros: feedback_pros?.trim() || null,
            feedback_cons: feedback_cons?.trim() || null,
            feedback_recommendations: feedback_recommendations?.trim() || null,
            pass_fail: typeof pass_fail === 'boolean' ? pass_fail : null,
            duration_sec: duration_sec || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'assignment_id' }
        )

      if (draftError) {
        return NextResponse.json({ error: draftError.message }, { status: 500 })
      }

      await db
        .from('assignments')
        .update({ status: 'evaluating' })
        .eq('assignment_id', id)

      return NextResponse.json({ success: true, draft: true })
    }

    if (!feedback_pros?.trim() || !feedback_cons?.trim() || !feedback_recommendations?.trim()) {
      return NextResponse.json(
        { error: 'feedback_pros, feedback_cons, and feedback_recommendations are required' },
        { status: 400 }
      )
    }

    const metrics = deck.cohort_id
      ? (await getEffectiveCohortEvaluationSettings(deck.cohort_id, settingsDb)).evaluation_metrics
      : getDefaultSettings().evaluation_metrics
    const validatedScores: Record<string, number> = {}

    for (const metric of metrics) {
      const raw = criterion_scores[metric.id]
      const parsed = parseMetricScore(raw)
      if (parsed === null) {
        return NextResponse.json({ error: `Missing/invalid score for ${metric.id}` }, { status: 400 })
      }

      const min = metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1)
      const max = metric.max_score ?? 7
      if (parsed < min || parsed > max) {
        return NextResponse.json(
          { error: `Score for ${metric.id} must be between ${min} and ${max}` },
          { status: 400 }
        )
      }

      validatedScores[metric.id] = Number(parsed)
    }

    const overallScore = calculateWeightedScore(validatedScores, metrics)
    const resolvedDecision = typeof pass_fail === 'boolean' ? pass_fail : (recommend_vote === 'Y')
    const resolvedVote: 'Y' | 'N' = recommend_vote || (resolvedDecision ? 'Y' : 'N')

    const evaluationPayload = {
        assignment_id: id,
        criterion_scores: validatedScores,
        metrics_config: metrics,
        prompt_used: 'Manual human evaluator submission',
        llm_model: 'human-manual',
        overall_score: Number(overallScore.toFixed(2)),
        feedback_pros: feedback_pros.trim(),
        feedback_cons: feedback_cons.trim(),
        feedback_recommendations: feedback_recommendations.trim(),
        pass_fail: resolvedDecision,
        recommend_vote: resolvedVote,
        duration_sec: duration_sec || null,
        evaluation_source: 'human',
        evaluator_user_id: auth.user.id,
        submitted_at: new Date().toISOString(),
      }

    const writeQuery = existing.data?.evaluation_id
      ? db
          .from('evaluations')
          .update(evaluationPayload)
          .eq('evaluation_id', existing.data.evaluation_id)
          .select('evaluation_id')
          .single()
      : db
          .from('evaluations')
          .insert(evaluationPayload)
          .select('evaluation_id')
          .single()

    const { data: inserted, error: insertError } = await writeQuery

    if (insertError || !inserted?.evaluation_id) {
      return NextResponse.json({ error: 'Failed to submit evaluation' }, { status: 500 })
    }

    await db
      .from('human_evaluation_drafts')
      .delete()
      .eq('assignment_id', id)
      .eq('evaluator_user_id', auth.user.id)

    await db
      .from('assignments')
      .update({ status: 'completed' })
      .eq('assignment_id', id)

    // Mark deck completed when no pending/evaluating assignments remain.
    if (assignment.deck_id) {
      const { data: openAssignments } = await db
        .from('assignments')
        .select('assignment_id')
        .eq('deck_id', assignment.deck_id)
        .in('status', ['pending', 'evaluating'])

      if (!openAssignments || openAssignments.length === 0) {
        await db
          .from('decks')
          .update({ status: 'completed' })
          .eq('deck_id', assignment.deck_id)
      }
    }

    return NextResponse.json({ success: true, evaluation_id: inserted.evaluation_id })
  } catch {
    return NextResponse.json({ error: 'Failed to submit evaluation' }, { status: 500 })
  }
}
