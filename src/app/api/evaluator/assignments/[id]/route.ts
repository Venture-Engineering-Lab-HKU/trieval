import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole } from '@/lib/server-auth'
import { calculateWeightedScore } from '@/lib/prompt-generator'
import type { EvaluationMetric } from '@/lib/types'
import { getDefaultSettings } from '@/lib/settings-manager'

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
        version,
        status,
        file_url,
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
 * GET /api/evaluator/assignments/:id
 * Fetch assignment details and team metric config for manual scoring.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['evaluator'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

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

    const { data: settings, error: settingsError } = await db
      .from('user_settings')
      .select('evaluation_metrics')
      .eq('team_id', deck.team_id)
      .single()

    if (settingsError) {
      console.warn('Failed to load team settings; using default metrics:', settingsError.message)
    }

    const metrics = (settings?.evaluation_metrics as EvaluationMetric[] | undefined)
      || getDefaultSettings().evaluation_metrics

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

    return NextResponse.json({
      assignment,
      metrics,
      existingEvaluation: existingEvaluation || null,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch assignment details' }, { status: 500 })
  }
}

/**
 * POST /api/evaluator/assignments/:id
 * Submit manual evaluation for assigned deck.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['evaluator'])
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { id } = await params
    const { assignment, error } = await resolveAssignment(db, id, auth.user.id)
    if (error || !assignment) {
      return NextResponse.json({ error: error || 'Assignment not found' }, { status: 404 })
    }

    const existing = await db
      .from('evaluations')
      .select('evaluation_id')
      .eq('assignment_id', id)
      .maybeSingle()

    if (existing.data?.evaluation_id) {
      return NextResponse.json({ error: 'Evaluation already submitted for this assignment' }, { status: 409 })
    }

    const deck = Array.isArray(assignment.decks) ? assignment.decks[0] : assignment.decks
    if (!deck?.team_id) {
      return NextResponse.json({ error: 'Team not found for assignment' }, { status: 404 })
    }

    const { data: settings, error: settingsError } = await db
      .from('user_settings')
      .select('evaluation_metrics')
      .eq('team_id', deck.team_id)
      .single()

    if (settingsError) {
      console.warn('Failed to load team settings; using default metrics:', settingsError.message)
    }

    const body = await request.json()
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

    if (!feedback_pros?.trim() || !feedback_cons?.trim() || !feedback_recommendations?.trim()) {
      return NextResponse.json(
        { error: 'feedback_pros, feedback_cons, and feedback_recommendations are required' },
        { status: 400 }
      )
    }

    const metrics = (settings?.evaluation_metrics as EvaluationMetric[] | undefined)
      || getDefaultSettings().evaluation_metrics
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

    const { data: inserted, error: insertError } = await db
      .from('evaluations')
      .insert({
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
      })
      .select('evaluation_id')
      .single()

    if (insertError || !inserted?.evaluation_id) {
      return NextResponse.json({ error: 'Failed to submit evaluation' }, { status: 500 })
    }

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
