import { NextRequest, NextResponse } from 'next/server'
import type { LLMProvider } from '@/lib/types'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { normalizeEvaluationDepth } from '@/lib/evaluation-agent/persistence'
import { kickEvaluationQueue } from '@/lib/evaluation-agent/dispatch'
import { markEvaluationQueued } from '@/lib/evaluation-agent/queue'
import {
  getPanelName,
  isAllowedComparisonProvider,
  normalizeComparisonGroupJudgeAssignmentMode,
  type ComparisonGroupJudgeRow,
  type ComparisonGroupRow,
} from '@/lib/workspace/comparison-groups'
import {
  normalizeComparisonTrack,
  type ComparisonTrack,
} from '@/lib/workspace/comparison-track'

export const maxDuration = 300

// Jobs are created this many at a time; each creation makes several reads.
const JOB_CREATION_BATCH = 5

type DeckRow = {
  deck_id: string
  team_id: string
  cohort_id?: string | null
  status: string
  content_type?: 'pdf' | 'image' | 'video' | null
}

type VideoAnalysisRow = {
  deck_id: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
}

type AssignmentRow = {
  assignment_id: string
  judge_id: string | null
  assignment_type?: 'ai' | 'human' | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

type RunMode = 'pending' | 'failed' | 'all'

type JudgeRow = {
  judge_id: string
  comparison_tracks?: string[] | null
  expertise?: string | null
  traits?: unknown
}

function parseRunMode(value: unknown): RunMode {
  if (value === 'failed') return 'failed'
  if (value === 'all') return 'all'
  return 'pending'
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase
  const jobDb = createServiceRoleClient() || db

  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Group id is required' }, { status: 400 })
    }

    const body = await request.json().catch(() => ({}))
    const runMode = parseRunMode(body?.mode)
    const judgeIdsInput = Array.isArray(body?.judge_ids) ? body.judge_ids : null
    const requestedJudgeIds = judgeIdsInput
      ? Array.from(
          new Set(
            judgeIdsInput
              .map((value: unknown) => String(value).trim())
              .filter(Boolean)
          )
        )
      : null

    const { data: groupData, error: groupError } = await db
      .from('comparison_groups')
      .select('*')
      .eq('group_id', id)
      .single()

    if (groupError || !groupData) {
      return NextResponse.json({ error: 'Comparison group not found' }, { status: 404 })
    }

    const group: ComparisonGroupRow = {
      ...(groupData as ComparisonGroupRow),
      track: normalizeComparisonTrack((groupData as { track?: unknown }).track),
      judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(
        (groupData as { judge_assignment_mode?: unknown }).judge_assignment_mode
      ),
    }
    const selectedTrack: ComparisonTrack = group.track
    const judgeAssignmentMode = group.judge_assignment_mode

    if (!isAllowedComparisonProvider(group.llm_provider)) {
      return NextResponse.json({ error: 'Group has invalid llm_provider' }, { status: 400 })
    }

    // judge_ids override is only for fixed mode
    if (judgeAssignmentMode !== 'fixed' && requestedJudgeIds) {
      return NextResponse.json(
        { error: 'judge_ids are only allowed for fixed judge assignment mode' },
        { status: 400 }
      )
    }

    // Fixed mode: handle optional judge_ids override (any count, any track)
    if (requestedJudgeIds && judgeAssignmentMode === 'fixed') {
      if (requestedJudgeIds.length === 0) {
        return NextResponse.json({ error: 'judge_ids must not be empty' }, { status: 400 })
      }

      const { data: judges, error: judgesError } = await db
        .from('judges')
        .select('judge_id')
        .in('judge_id', requestedJudgeIds)

      if (judgesError) {
        return NextResponse.json({ error: judgesError.message }, { status: 500 })
      }

      if (((judges || []) as JudgeRow[]).length !== requestedJudgeIds.length) {
        return NextResponse.json({ error: 'One or more judge_ids are invalid' }, { status: 400 })
      }

      // Replace the fixed panel
      const { error: clearError } = await db
        .from('comparison_group_judges')
        .delete()
        .eq('group_id', id)

      if (clearError) {
        return NextResponse.json({ error: clearError.message }, { status: 500 })
      }

      const judgeRows = requestedJudgeIds.map((judgeId, index) => ({
        group_id: id,
        judge_id: judgeId,
        panel_name: getPanelName(index),
        position: index + 1,
      }))

      const { error: insertJudgesError } = await db
        .from('comparison_group_judges')
        .insert(judgeRows)

      if (insertJudgesError) {
        return NextResponse.json({ error: insertJudgesError.message }, { status: 500 })
      }
    }

    // --- Resolve the judge list for this run ---
    let groupJudges: ComparisonGroupJudgeRow[] = []
    let groupJudgeIds: string[] = []

    if (judgeAssignmentMode === 'fixed') {
      const { data: groupJudgesData, error: groupJudgesError } = await db
        .from('comparison_group_judges')
        .select('judge_id, panel_name, position, judges (judge_id, name)')
        .eq('group_id', id)
        .order('position', { ascending: true })

      if (groupJudgesError) {
        return NextResponse.json({ error: groupJudgesError.message }, { status: 500 })
      }

      groupJudges = (groupJudgesData || []) as ComparisonGroupJudgeRow[]
      if (groupJudges.length === 0) {
        return NextResponse.json({ error: 'No judges assigned to this fixed panel' }, { status: 400 })
      }
      groupJudgeIds = groupJudges.map((j) => j.judge_id)

    } else if (judgeAssignmentMode === 'all') {
      // Fetch every judge in the system (no track filter)
      const { data: allJudges, error: allJudgesError } = await db
        .from('judges')
        .select('judge_id, name')
        .order('judge_id', { ascending: true })

      if (allJudgesError) {
        return NextResponse.json({ error: allJudgesError.message }, { status: 500 })
      }

      const judgeList = (allJudges || []) as { judge_id: string; name: string }[]
      if (judgeList.length === 0) {
        return NextResponse.json({ error: 'No judges found in the system' }, { status: 400 })
      }

      groupJudgeIds = judgeList.map((j) => j.judge_id)
      groupJudges = judgeList.map((j, index) => ({
        judge_id: j.judge_id,
        panel_name: getPanelName(index),
        position: index + 1,
        judges: { judge_id: j.judge_id, name: j.name },
      }))
    }
    // flexible: judges are assigned per deck at evaluation time (existing logic below)

    const effectiveRunMode: RunMode = requestedJudgeIds ? 'all' : runMode

    const { data: decksData, error: decksError } = await db
      .from('decks')
      .select('deck_id, team_id, cohort_id, status, content_type')
      .eq('comparison_group_id', id)

    if (decksError) {
      return NextResponse.json({ error: decksError.message }, { status: 500 })
    }

    const allDecks = (decksData || []) as DeckRow[]
    if (allDecks.length === 0) {
      return NextResponse.json({ error: 'No decks found in this comparison group' }, { status: 400 })
    }

    const videoDeckIds = allDecks
      .filter((deck) => (deck.content_type || 'pdf') === 'video')
      .map((deck) => deck.deck_id)

    let videoAnalysisStatusByDeckId = new Map<string, VideoAnalysisRow['status']>()
    if (videoDeckIds.length > 0) {
      const { data: videoAnalysesData, error: videoAnalysesError } = await db
        .from('video_analyses')
        .select('deck_id, status')
        .in('deck_id', videoDeckIds)

      if (videoAnalysesError) {
        return NextResponse.json({ error: videoAnalysesError.message }, { status: 500 })
      }

      videoAnalysisStatusByDeckId = new Map(
        ((videoAnalysesData || []) as VideoAnalysisRow[]).map((row) => [row.deck_id, row.status])
      )
    }

    const candidateDecks =
      effectiveRunMode === 'failed'
        ? allDecks.filter((deck) => deck.status === 'failed')
        : allDecks

    const readyCandidateDecks = candidateDecks.filter((deck) => {
      if ((deck.content_type || 'pdf') !== 'video') return true
      return videoAnalysisStatusByDeckId.get(deck.deck_id) === 'completed'
    })
    const skippedVideoDecks = candidateDecks.length - readyCandidateDecks.length

    if (candidateDecks.length === 0) {
      return NextResponse.json({
        success: true,
        group_id: id,
        mode: effectiveRunMode,
        deck_count: 0,
        message: 'No decks matched the selected run mode',
      })
    }

    if (readyCandidateDecks.length === 0) {
      return NextResponse.json({
        success: true,
        group_id: id,
        mode: effectiveRunMode,
        deck_count: 0,
        skipped_video_analysis_count: skippedVideoDecks,
        message:
          skippedVideoDecks > 0
            ? 'No submissions are ready yet. Some videos are still analyzing or need analysis to be retried.'
            : 'Nothing to evaluate for this run mode',
      })
    }

    const deckIdsToGenerate: string[] = []

    for (const deck of readyCandidateDecks) {
      const { data: existingAssignments, error: existingError } = await db
        .from('assignments')
        .select('assignment_id, judge_id, assignment_type, status')
        .eq('deck_id', deck.deck_id)

      if (existingError) {
        return NextResponse.json({ error: existingError.message }, { status: 500 })
      }

      const allAssignments = (existingAssignments || []) as AssignmentRow[]
      const existingAiAssignments = allAssignments.filter((row) => (row.assignment_type || 'ai') === 'ai')

      const shouldResetDeck = effectiveRunMode === 'all' || effectiveRunMode === 'failed'

      if (shouldResetDeck && existingAiAssignments.length > 0) {
        const aiAssignmentIds = existingAiAssignments.map((a) => a.assignment_id)
        await db.from('evaluations').delete().in('assignment_id', aiAssignmentIds)
      }

      let targetAssignments: AssignmentRow[] = []

      if (judgeAssignmentMode === 'fixed' || judgeAssignmentMode === 'all') {
        // Both fixed and 'all' modes use an explicit judge list (groupJudgeIds)
        const existingGroupAssignments = existingAiAssignments.filter((row) =>
          row.judge_id ? groupJudgeIds.includes(row.judge_id) : false
        )

        const existingGroupJudgeIdSet = new Set(
          existingGroupAssignments
            .map((row) => row.judge_id)
            .filter((v): v is string => Boolean(v))
        )

        const missingJudges = groupJudges.filter((gj) => !existingGroupJudgeIdSet.has(gj.judge_id))

        let createdAssignments: AssignmentRow[] = []
        if (missingJudges.length > 0) {
          const assignmentRows = missingJudges.map((gj) => ({
            deck_id: deck.deck_id,
            judge_id: gj.judge_id,
            panel_name: gj.panel_name,
            assignment_type: 'ai',
            status: 'pending',
          }))

          const { data: insertedAssignments, error: insertError } = await db
            .from('assignments')
            .insert(assignmentRows)
            .select('assignment_id, judge_id, assignment_type, status')

          if (insertError) {
            return NextResponse.json({ error: insertError.message }, { status: 500 })
          }

          createdAssignments = (insertedAssignments || []) as AssignmentRow[]
        }

        targetAssignments = [...existingGroupAssignments, ...createdAssignments]

        // Mark any non-group AI assignments as failed (they're from a previous panel)
        if (judgeAssignmentMode === 'fixed') {
          const nonGroupAiAssignmentIds = existingAiAssignments
            .filter((row) => row.judge_id && !groupJudgeIds.includes(row.judge_id))
            .map((row) => row.assignment_id)

          if (nonGroupAiAssignmentIds.length > 0) {
            await db
              .from('assignments')
              .update({ status: 'failed' })
              .in('assignment_id', nonGroupAiAssignmentIds)
          }
        }

      } else {
        // Flexible mode: use existing assignments or auto-assign the default reviewer panel by track.
        targetAssignments = existingAiAssignments

        if (targetAssignments.length === 0) {
          const { selectAutoAssignmentJudges } = await import('@/lib/evaluation/judge-assignment')
          const selectedJudges = await selectAutoAssignmentJudges(db, deck.deck_id, {
            track: selectedTrack,
            limit: 3,
          })

          const assignmentRows = selectedJudges.map((judge, index) => ({
            deck_id: deck.deck_id,
            judge_id: judge.judge_id,
            panel_name: getPanelName(index),
            assignment_type: 'ai',
            status: 'pending',
          }))

          const { data: insertedAssignments, error: insertError } = await db
            .from('assignments')
            .insert(assignmentRows)
            .select('assignment_id, judge_id, assignment_type, status')

          if (insertError) {
            return NextResponse.json({ error: insertError.message }, { status: 500 })
          }

          targetAssignments = (insertedAssignments || []) as AssignmentRow[]
        }
      }

      if (targetAssignments.length === 0) continue

      const targetAssignmentIds = targetAssignments.map((row) => row.assignment_id)

      if (shouldResetDeck) {
        await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', targetAssignmentIds)

        await db.from('decks').update({ status: 'assigned' }).eq('deck_id', deck.deck_id)

        deckIdsToGenerate.push(deck.deck_id)
        continue
      }

      const failedAssignmentIds = targetAssignments
        .filter((a) => a.status === 'failed')
        .map((a) => a.assignment_id)

      if (failedAssignmentIds.length > 0) {
        await db
          .from('assignments')
          .update({ status: 'pending' })
          .in('assignment_id', failedAssignmentIds)
      }

      const hasPendingAssignments =
        targetAssignments.some((a) => a.status === 'pending') || failedAssignmentIds.length > 0

      const shouldQueue =
        hasPendingAssignments ||
        deck.status === 'uploaded' ||
        deck.status === 'assigned' ||
        deck.status === 'failed'

      if (shouldQueue) {
        if (deck.status === 'uploaded' || deck.status === 'failed') {
          await db.from('decks').update({ status: 'assigned' }).eq('deck_id', deck.deck_id)
        }
        if (deck.status !== 'evaluating') {
          deckIdsToGenerate.push(deck.deck_id)
        }
      }
    }

    if (deckIdsToGenerate.length === 0) {
      return NextResponse.json({
        success: true,
        group_id: id,
        mode: effectiveRunMode,
        deck_count: 0,
        skipped_video_analysis_count: skippedVideoDecks,
        message:
          skippedVideoDecks > 0
            ? 'No additional submissions are ready. Some videos are still analyzing or need analysis to be retried.'
            : 'Nothing to evaluate for this run mode',
      })
    }

    await db
      .from('comparison_groups')
      .update({
        status: 'running',
        started_at: new Date().toISOString(),
        completed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('group_id', id)

    const deckById = new Map(readyCandidateDecks.map((deck) => [deck.deck_id, deck]))
    const llmProvider = group.llm_provider as LLMProvider
    const evaluationDepth = normalizeEvaluationDepth(body?.evaluation_depth)
    const fixedJudgePanel = (judgeAssignmentMode === 'fixed' || judgeAssignmentMode === 'all') && groupJudgeIds.length > 0

    // Every deck gets a saved, queued job before the response, so a killed
    // request cannot drop decks. The scoring queue runs them a few at a time
    // and closes the group run when the last one ends.
    const results: PromiseSettledResult<string>[] = []
    for (let index = 0; index < deckIdsToGenerate.length; index += JOB_CREATION_BATCH) {
      const batch = deckIdsToGenerate.slice(index, index + JOB_CREATION_BATCH)
      results.push(...await Promise.allSettled(batch.map(async (deckId) => {
        const deck = deckById.get(deckId)
        if (!deck) throw new Error(`Deck not found for comparison run: ${deckId}`)

        const jobId = await startEvaluationJob({
          db: jobDb,
          payload: {
            deckId,
            teamId: deck.team_id,
            cohortId: deck.cohort_id ?? null,
            createdByUserId: auth.user.id,
            mode: 'standard',
            evaluationDepth,
            reviewerSelection: fixedJudgePanel ? 'manual' : 'random',
            requestedJudgeIds: fixedJudgePanel ? groupJudgeIds : [],
            avoidPreviousJudges: false,
            userNotes: `Comparison group ${id}`,
            comparisonGroupId: id,
          },
        })
        try {
          await markEvaluationQueued(jobDb, { jobId, deckId })
        } catch (error) {
          console.error(`[comparison-run] could not mark ${deckId} as queued:`, error)
        }
        return jobId
      })))
    }
    const queuedCount = results.filter((result) => result.status === 'fulfilled').length
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.error(`[comparison-run] deck not queued ${deckIdsToGenerate[index]}:`, result.reason)
      }
    })

    if (queuedCount === 0) {
      await db
        .from('comparison_groups')
        .update({
          status: 'failed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('group_id', id)
      return NextResponse.json({ error: 'No submission could be queued for evaluation' }, { status: 500 })
    }

    kickEvaluationQueue(jobDb)

    const modeLabel =
      judgeAssignmentMode === 'all'
        ? `All ${groupJudgeIds.length} judges`
        : judgeAssignmentMode === 'fixed'
          ? `Fixed panel (${groupJudgeIds.length} judges)`
          : 'Flexible assignment'

    const baseMessage =
      effectiveRunMode === 'all'
        ? `Re-evaluation started for all ready submissions — ${modeLabel}`
        : effectiveRunMode === 'failed'
          ? 'Re-evaluation started for failed submissions that are ready'
          : `Evaluation started for ready submissions — ${modeLabel}`

    const notQueued = deckIdsToGenerate.length - queuedCount
    return NextResponse.json({
      success: true,
      group_id: id,
      mode: effectiveRunMode,
      deck_count: queuedCount,
      not_queued_count: notQueued,
      judge_count: groupJudgeIds.length || null,
      skipped_video_analysis_count: skippedVideoDecks,
      llm_provider: llmProvider,
      judge_assignment_mode: judgeAssignmentMode,
      message: [
        baseMessage,
        notQueued > 0 ? `${notQueued} submission${notQueued === 1 ? '' : 's'} could not be queued` : null,
        skippedVideoDecks > 0 ? `${skippedVideoDecks} video submission${skippedVideoDecks === 1 ? '' : 's'} still need analysis` : null,
      ].filter(Boolean).join('. ') + (notQueued > 0 || skippedVideoDecks > 0 ? '.' : ''),
    })
  } catch (error) {
    console.error('Failed to run comparison group:', error)
    return NextResponse.json({ error: 'Failed to run comparison group' }, { status: 500 })
  }
}
