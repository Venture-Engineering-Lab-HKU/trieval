import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { formatPitchFileName } from '@/lib/branches'

type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  llm_model?: string | null
  criterion_scores?: Record<string, number> | null
  metrics_config?: unknown
  assignments: {
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: { judge_id: string; name: string } | null
  } | Array<{
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: { judge_id: string; name: string } | null
  }>
}

function asOne<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['entrepreneur'])
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { id } = await params

    const { data: team, error: teamError } = await db
      .from('teams')
      .select('team_id, team_name, track, created_at')
      .eq('team_id', id)
      .eq('owner_user_id', auth.user.id)
      .single()

    if (teamError || !team) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    const { data: branches, error: branchesError } = await db
      .from('decks')
      .select(`
        deck_id,
        status,
        file_url,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        branch_name,
        branch_notes,
        branch_order,
        branch_created_from_deck_id,
        content_type,
        source_type
      `)
      .eq('team_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .order('branch_order', { ascending: true })
      .order('created_at', { ascending: true })

    if (branchesError) {
      return NextResponse.json({ error: 'Failed to load branches' }, { status: 500 })
    }

    const deckIds = (branches || []).map((branch) => branch.deck_id)
    let evaluationsByDeckId = new Map<string, EvaluationRow[]>()

    if (deckIds.length > 0) {
      const { data: evaluations, error: evaluationsError } = await db
        .from('evaluations')
        .select(`
          evaluation_id,
          overall_score,
          pass_fail,
          recommend_vote,
          feedback_pros,
          feedback_cons,
          feedback_recommendations,
          created_at,
          llm_model,
          criterion_scores,
          metrics_config,
          assignments!inner (
            assignment_id,
            deck_id,
            panel_name,
            status,
            assignment_type,
            judges (
              judge_id,
              name
            )
          )
        `)
        .in('assignments.deck_id', deckIds)
        .order('created_at', { ascending: false })

      if (evaluationsError) {
        return NextResponse.json({ error: 'Failed to load reports' }, { status: 500 })
      }

      evaluationsByDeckId = new Map()
      ;((evaluations || []) as EvaluationRow[]).forEach((evaluation) => {
        const assignment = asOne(evaluation.assignments)
        if (!assignment?.deck_id) return
        const current = evaluationsByDeckId.get(assignment.deck_id) || []
        current.push(evaluation)
        evaluationsByDeckId.set(assignment.deck_id, current)
      })
    }

    return NextResponse.json({
      submission: {
        submission_id: team.team_id,
        title: team.team_name,
        track: team.track,
        created_at: team.created_at,
      },
      branches: (branches || []).map((branch) => {
        const evaluations = (evaluationsByDeckId.get(branch.deck_id) || []).map((evaluation) => {
          const assignment = asOne(evaluation.assignments)
          const judge = asOne(assignment?.judges)

          return {
            ...evaluation,
            assignment_id: assignment?.assignment_id || null,
            assignment_type: assignment?.assignment_type || null,
            panel_name: assignment?.panel_name || null,
            judge_id: judge?.judge_id || null,
            judge_name: judge?.name || null,
            assignments: undefined,
          }
        })

        return {
          branch_id: branch.deck_id,
          branch_name: formatPitchFileName(branch.branch_name, branch.branch_order),
          branch_notes: branch.branch_notes,
          branch_order: branch.branch_order || 1,
          branch_created_from_deck_id: branch.branch_created_from_deck_id,
          status: branch.status,
          file_url: branch.file_url,
          requested_evaluation_mode: branch.requested_evaluation_mode,
          request_notes: branch.request_notes,
          created_at: branch.created_at,
          content_type: branch.content_type,
          source_type: branch.source_type,
          latest_report: evaluations[0] || null,
          reports: evaluations,
        }
      }),
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load submission' }, { status: 500 })
  }
}
