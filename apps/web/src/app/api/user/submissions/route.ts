import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { DEFAULT_BRANCH_NAME, normalizeBranchName } from '@/lib/workspace/branches'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'
import { formatVersionName, getNextVersionName } from '@/lib/versions/version-format'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RequestMode = 'ai' | 'human' | 'hybrid'

type DeckRow = {
  deck_id: string
  team_id: string
  submission_group_id?: string | null
  cohort_id?: string | null
  status: string
  file_url?: string | null
  requested_evaluation_mode: RequestMode
  request_notes?: string | null
  requested_at?: string | null
  created_at: string
  branch_name?: string | null
  branch_notes?: string | null
  branch_order?: number | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
  teams: {
    team_id?: string
    team_name: string
    track?: string | null
  } | Array<{
    team_id?: string
    team_name: string
    track?: string | null
  }>
  cohorts?: {
    cohort_id: string
    name: string
    evaluation_mode_policy?: string | null
    locked_evaluation_mode?: RequestMode | null
  } | Array<{
    cohort_id: string
    name: string
    evaluation_mode_policy?: string | null
    locked_evaluation_mode?: RequestMode | null
  }> | null
}

function isRequestMode(value: unknown): value is RequestMode {
  return value === 'ai' || value === 'human' || value === 'hybrid'
}

function asOne<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function resolveLegacyVersion(branchCount: number): 'before' | 'after' {
  return branchCount === 0 ? 'before' : 'after'
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { data: decks, error } = await db
      .from('decks')
      .select(`
        deck_id,
        team_id,
        submission_group_id,
        cohort_id,
        status,
        file_url,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        branch_name,
        branch_notes,
        branch_order,
        content_type,
        source_type,
        teams (
          team_id,
          team_name,
          track
        ),
        cohorts (
          cohort_id,
          name,
          evaluation_mode_policy,
          locked_evaluation_mode
        )
      `)
      .eq('submitted_by_user_id', auth.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const branchRows = (decks || []) as DeckRow[]
    const deckIds = branchRows.map((deck) => deck.deck_id)
    const groupIds = Array.from(new Set(
      branchRows.map((deck) => deck.submission_group_id).filter((value): value is string => Boolean(value))
    ))
    const { data: submissionGroups } = groupIds.length > 0
      ? await db
        .from('submission_groups')
        .select('submission_group_id, title, cohort_id, submission_method, created_at, updated_at')
        .in('submission_group_id', groupIds)
      : { data: [] }
    const groupById = new Map((submissionGroups || []).map((group) => [group.submission_group_id, group]))
    const { data: evaluationJobs } = deckIds.length > 0
      ? await db
        .from('evaluation_jobs')
        .select('deck_id, status, created_at')
        .in('deck_id', deckIds)
        .order('created_at', { ascending: false })
      : { data: [] }
    const latestJobByDeckId = new Map<string, string>()
    for (const job of evaluationJobs || []) {
      if (!latestJobByDeckId.has(job.deck_id)) latestJobByDeckId.set(job.deck_id, job.status)
    }
    const scoreSummaries = await fetchAdminDeckEvaluationSummaries(db, deckIds)

    const submissionMap = new Map<string, {
      submission_id: string
      title: string
      track: string | null
      team_context: {
        team_id: string
        name: string
        evaluation_mode_policy?: string | null
        locked_evaluation_mode?: RequestMode | null
      } | null
      latest_status: string
      latest_score: number | null
      latest_score_at: string | null
      updated_at: string
      branches: Array<{
        branch_id: string
        branch_name: string
        branch_order: number
        status: string
        latest_score: number | null
        created_at: string
      }>
    }>()

    for (const deck of branchRows) {
      const team = asOne(deck.teams)
      const cohort = asOne(deck.cohorts)
      const submissionId = deck.team_id
      const scoreSummary = scoreSummaries.get(deck.deck_id)
      const latestJobStatus = latestJobByDeckId.get(deck.deck_id)
      const displayStatus = latestJobStatus === 'queued' || latestJobStatus === 'running'
        ? 'evaluating'
        : latestJobStatus === 'completed' || latestJobStatus === 'partial'
          ? 'completed'
          : latestJobStatus === 'failed'
            ? 'failed'
            : deck.status
      const existing = submissionMap.get(submissionId)
      const branch = {
        branch_id: deck.deck_id,
        branch_name: formatVersionName(deck.branch_name, deck.branch_order),
        branch_order: deck.branch_order || 1,
        status: displayStatus,
        latest_score: scoreSummary?.average_score ?? null,
        created_at: deck.created_at,
      }

      if (!existing) {
        submissionMap.set(submissionId, {
          submission_id: submissionId,
          title: team?.team_name || 'Untitled submission',
          track: team?.track || null,
          team_context: cohort ? {
            team_id: cohort.cohort_id,
            name: cohort.name,
            evaluation_mode_policy: cohort.evaluation_mode_policy,
            locked_evaluation_mode: cohort.locked_evaluation_mode,
          } : null,
          latest_status: displayStatus,
          latest_score: scoreSummary?.average_score ?? null,
          latest_score_at: scoreSummary?.latest_created_at ?? null,
          updated_at: deck.created_at,
          branches: [branch],
        })
        continue
      }

      existing.branches.push(branch)
      if (new Date(deck.created_at).getTime() > new Date(existing.updated_at).getTime()) {
        existing.latest_status = displayStatus
        existing.updated_at = deck.created_at
      }
      if (
        scoreSummary &&
        (!existing.latest_score_at ||
          new Date(scoreSummary.latest_created_at).getTime() > new Date(existing.latest_score_at).getTime())
      ) {
        existing.latest_score = scoreSummary.average_score
        existing.latest_score_at = scoreSummary.latest_created_at
      }
    }

    const submissions = Array.from(submissionMap.values())
      .map((submission) => ({
        ...submission,
        branches: submission.branches.sort(
          (a, b) => a.branch_order - b.branch_order ||
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        ),
      }))
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())

    type SubmissionGroup = {
      submission_group_id: string
      title: string
      cohort_id: string | null
      submission_method: string
      created_at: string
      updated_at: string
      submission_count: number
      completed_count: number
      failed_count: number
      active_count: number
      average_score: number | null
      submissions: typeof submissions
    }

    const grouped = new Map<string, SubmissionGroup>()
    for (const deck of branchRows) {
      const groupId = deck.submission_group_id
      if (!groupId || !groupById.has(groupId)) continue
      const group = groupById.get(groupId)!
      const submission = submissions.find((candidate) => candidate.submission_id === deck.team_id)
      if (!submission) continue
      const existing = grouped.get(groupId)
      if (existing) {
        if (!existing.submissions.some((candidate) => candidate.submission_id === submission.submission_id)) {
          existing.submissions.push(submission)
          existing.submission_count += 1
        }
        continue
      }
      grouped.set(groupId, {
        submission_group_id: groupId,
        title: group.title,
        cohort_id: group.cohort_id,
        submission_method: group.submission_method,
        created_at: group.created_at,
        updated_at: group.updated_at,
        submission_count: 1,
        completed_count: 0,
        failed_count: 0,
        active_count: 0,
        average_score: null,
        submissions: [submission],
      })
    }

    for (const group of grouped.values()) {
      const scores: number[] = []
      for (const submission of group.submissions) {
        if (submission.latest_score !== null) scores.push(submission.latest_score)
        if (submission.latest_status === 'completed') group.completed_count += 1
        else if (submission.latest_status === 'failed') group.failed_count += 1
        else if (submission.latest_status === 'evaluating' || submission.latest_status === 'uploaded') group.active_count += 1
      }
      group.average_score = scores.length > 0
        ? scores.reduce((sum, score) => sum + score, 0) / scores.length
        : null
      group.submissions.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    }

    const groupedSubmissions = Array.from(grouped.values())
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    const groupedDeckIds = new Set(branchRows.filter((deck) => deck.submission_group_id).map((deck) => deck.team_id))
    const ungroupedSubmissions = submissions.filter((submission) => !groupedDeckIds.has(submission.submission_id))

    return NextResponse.json({
      data: submissions,
      groups: groupedSubmissions,
      ungrouped: ungroupedSubmissions,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const body = await request.json()
    const title = typeof body?.team_name === 'string' ? body.team_name.trim() : ''
    const fileUrl = typeof body?.file_url === 'string' ? body.file_url.trim() : ''
    const cohortId = typeof body?.cohort_id === 'string' && body.cohort_id.trim()
      ? body.cohort_id.trim()
      : null
    const requestMode = isRequestMode(body?.requested_evaluation_mode)
      ? body.requested_evaluation_mode
      : 'ai'
    const contentType = parseDeckContentType(body?.content_type)
    const branchName = normalizeBranchName(body?.branch_name, DEFAULT_BRANCH_NAME)
    const notes = typeof body?.request_notes === 'string' && body.request_notes.trim()
      ? body.request_notes.trim()
      : null
    const submissionGroupId = typeof body?.submission_group_id === 'string' && body.submission_group_id.trim()
      ? body.submission_group_id.trim()
      : null

    if (!title) {
      return NextResponse.json({ error: 'Submission title is required' }, { status: 400 })
    }

    if (!fileUrl) {
      return NextResponse.json({ error: 'File URL is required' }, { status: 400 })
    }

    if (submissionGroupId) {
      const { data: group } = await db
        .from('submission_groups')
        .select('submission_group_id')
        .eq('submission_group_id', submissionGroupId)
        .eq('owner_user_id', auth.user.id)
        .maybeSingle()
      if (!group) return NextResponse.json({ error: 'Submission group not found' }, { status: 404 })
    }

    let resolvedRequestMode = requestMode
    if (cohortId) {
      const { data: membership } = await db
        .from('cohort_members')
        .select('cohort_member_id')
        .eq('cohort_id', cohortId)
        .eq('user_id', auth.user.id)
        .eq('role', 'entrepreneur')
        .maybeSingle()

      const { data: adminMembership } = await db
        .from('cohort_admins')
        .select('cohort_admin_id')
        .eq('cohort_id', cohortId)
        .eq('user_id', auth.user.id)
        .maybeSingle()

      if (!membership && !adminMembership) {
        return NextResponse.json({ error: 'You are not a member of this team' }, { status: 403 })
      }

      const { data: cohort } = await db
        .from('cohorts')
        .select('evaluation_mode_policy, locked_evaluation_mode, submission_opens_at, submission_closes_at')
        .eq('cohort_id', cohortId)
        .single()

      if (cohort?.submission_opens_at && new Date(cohort.submission_opens_at).getTime() > Date.now()) {
        return NextResponse.json({ error: 'This team submission window is not open yet' }, { status: 400 })
      }

      if (cohort?.submission_closes_at && new Date(cohort.submission_closes_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'This team submission window has closed' }, { status: 400 })
      }

      if (
        cohort?.evaluation_mode_policy === 'locked' &&
        isRequestMode(cohort.locked_evaluation_mode)
      ) {
        resolvedRequestMode = cohort.locked_evaluation_mode
      }
    }

    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', title)
      .eq('owner_user_id', auth.user.id)
      .maybeSingle()

    let teamId = existingTeam?.team_id
    if (!teamId) {
      const { data: team, error: teamError } = await db
        .from('teams')
        .insert({
          team_name: title,
          owner_user_id: auth.user.id,
        })
        .select('team_id')
        .single()

      if (teamError || !team?.team_id) {
        return NextResponse.json({ error: 'Failed to create submission' }, { status: 500 })
      }
      teamId = team.team_id
    }

    const { count } = await db
      .from('decks')
      .select('deck_id', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .eq('submitted_by_user_id', auth.user.id)

    const branchCount = count || 0
    const versionName = branchCount > 0 && branchName === DEFAULT_BRANCH_NAME
      ? getNextVersionName(branchCount)
      : branchName
    const { data: branch, error: branchError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version: resolveLegacyVersion(branchCount),
        file_url: fileUrl,
        status: 'uploaded',
        submitted_by_user_id: auth.user.id,
        requested_evaluation_mode: resolvedRequestMode,
        request_notes: notes,
        requested_at: new Date().toISOString(),
        branch_name: versionName,
        branch_notes: notes,
        branch_order: branchCount + 1,
        content_type: contentType === 'video' ? 'pdf' : contentType,
        source_type: 'upload',
        cohort_id: cohortId,
        submission_group_id: submissionGroupId,
      })
      .select('deck_id')
      .single()

    if (branchError || !branch?.deck_id) {
      return NextResponse.json({ error: 'Failed to create version' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      submission_id: teamId,
      branch_id: branch.deck_id,
      version_id: branch.deck_id,
    }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create submission' }, { status: 500 })
  }
}
