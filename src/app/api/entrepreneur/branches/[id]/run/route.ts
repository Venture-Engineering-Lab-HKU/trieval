import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import { getEffectiveCohortEvaluationSettings, getEffectiveEvaluationSettings } from '@/lib/settings-manager'
import { selectAutoAssignmentJudges } from '@/lib/judge-assignment'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'
import { runEvaluationJob, startEvaluationJob } from '@/lib/evaluation-agent/job-runner'

type AssignmentRow = {
  assignment_id: string
  assignment_type?: 'ai' | 'human' | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const { id } = await params

    const { data: branch, error: branchError } = await db
      .from('decks')
      .select('deck_id, status, requested_evaluation_mode, team_id, cohort_id')
      .eq('deck_id', id)
      .eq('submitted_by_user_id', auth.user.id)
      .single()

    if (branchError || !branch) {
      return NextResponse.json({ error: 'Branch not found' }, { status: 404 })
    }

    if (branch.status === 'evaluating') {
      return NextResponse.json({ error: 'Evaluation is already running' }, { status: 409 })
    }

    if (branch.requested_evaluation_mode === 'human') {
      return NextResponse.json({
        success: true,
        message: 'Human review is queued for assignment.',
      })
    }

    if (branch.cohort_id) {
      const jobId = await startEvaluationJob({
        db: jobDb,
        payload: {
          deckId: id,
          teamId: branch.team_id,
          cohortId: branch.cohort_id,
          createdByUserId: auth.user.id,
          mode: 'standard',
          reviewerSelection: 'random',
          requestedJudgeIds: [],
          avoidPreviousJudges: false,
          userNotes: null,
        },
      })
      await runEvaluationJob({ db: jobDb, jobId })

      return NextResponse.json({
        success: true,
        message: 'Evaluation completed.',
        job_id: jobId,
      })
    }

    const { data: existingAssignments, error: assignmentError } = await db
      .from('assignments')
      .select('assignment_id, assignment_type, status')
      .eq('deck_id', id)

    if (assignmentError) {
      return NextResponse.json({ error: assignmentError.message }, { status: 500 })
    }

    const aiAssignments = ((existingAssignments || []) as AssignmentRow[]).filter(
      (assignment) => (assignment.assignment_type || 'ai') === 'ai'
    )

    const failedAssignmentIds = aiAssignments
      .filter((assignment) => assignment.status === 'failed')
      .map((assignment) => assignment.assignment_id)

    if (failedAssignmentIds.length > 0) {
      await db
        .from('assignments')
        .update({ status: 'pending' })
        .in('assignment_id', failedAssignmentIds)
    }

    const hasRunnableAssignment =
      aiAssignments.some((assignment) => assignment.status === 'pending') ||
      failedAssignmentIds.length > 0

    if (!hasRunnableAssignment && aiAssignments.length === 0) {
      const selectedJudges = await selectAutoAssignmentJudges(db, id, { limit: 3 })
      if (selectedJudges.length === 0) {
        return NextResponse.json({ error: 'No AI judges are available' }, { status: 400 })
      }

      const { error: insertError } = await db
        .from('assignments')
        .insert(
          selectedJudges.map((judge, index) => ({
            deck_id: id,
            judge_id: judge.judge_id,
            panel_name: `Panel ${index + 1}`,
            assignment_type: 'ai',
            status: 'pending',
            assigned_by_user_id: auth.user.id,
          }))
        )

      if (insertError) {
        return NextResponse.json({ error: insertError.message }, { status: 500 })
      }
    }

    await db
      .from('decks')
      .update({ status: 'assigned' })
      .eq('deck_id', id)

    const settings = branch.cohort_id
      ? await getEffectiveCohortEvaluationSettings(branch.cohort_id, db)
      : await getEffectiveEvaluationSettings(branch.team_id, db)
    await generateAllEvaluations(id, settings.default_llm_provider, { visualAnalysis: false }, db)

    return NextResponse.json({
      success: true,
      message: 'Evaluation completed.',
    })
  } catch (error) {
    console.error('Customer branch evaluation failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to run evaluation'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
