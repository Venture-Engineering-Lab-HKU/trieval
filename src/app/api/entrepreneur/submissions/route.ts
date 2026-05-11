import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { DEFAULT_BRANCH_NAME, normalizeBranchName } from '@/lib/branches'
import { formatVersionName } from '@/lib/versions/version-format'

type RequestMode = 'ai' | 'human' | 'hybrid'

type DeckRow = {
  deck_id: string
  team_id: string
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
  content_type?: 'pdf' | 'video' | null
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

type EvaluationRow = {
  overall_score: number
  pass_fail: boolean
  created_at: string
  assignments: {
    deck_id: string
  } | Array<{
    deck_id: string
  }>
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
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
    const { data: decks, error } = await db
      .from('decks')
      .select(`
        deck_id,
        team_id,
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
    let latestScoreByDeckId = new Map<string, EvaluationRow>()

    if (deckIds.length > 0) {
      const { data: evaluations } = await db
        .from('evaluations')
        .select(`
          overall_score,
          pass_fail,
          created_at,
          assignments!inner (
            deck_id
          )
        `)
        .in('assignments.deck_id', deckIds)
        .order('created_at', { ascending: false })

      latestScoreByDeckId = new Map()
      ;((evaluations || []) as EvaluationRow[]).forEach((evaluation) => {
        const assignment = asOne(evaluation.assignments)
        if (!assignment?.deck_id || latestScoreByDeckId.has(assignment.deck_id)) return
        latestScoreByDeckId.set(assignment.deck_id, evaluation)
      })
    }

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
      const latestEvaluation = latestScoreByDeckId.get(deck.deck_id)
      const existing = submissionMap.get(submissionId)
      const branch = {
        branch_id: deck.deck_id,
        branch_name: formatVersionName(deck.branch_name, deck.branch_order),
        branch_order: deck.branch_order || 1,
        status: deck.status,
        latest_score: latestEvaluation?.overall_score ?? null,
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
          latest_status: deck.status,
          latest_score: latestEvaluation?.overall_score ?? null,
          updated_at: deck.created_at,
          branches: [branch],
        })
        continue
      }

      existing.branches.push(branch)
      if (new Date(deck.created_at).getTime() > new Date(existing.updated_at).getTime()) {
        existing.latest_status = deck.status
        existing.updated_at = deck.created_at
      }
      if (latestEvaluation && (existing.latest_score === null || new Date(latestEvaluation.created_at).getTime() > new Date(existing.updated_at).getTime())) {
        existing.latest_score = latestEvaluation.overall_score
      }
    }

    const submissions = Array.from(submissionMap.values())
      .map((submission) => ({
        ...submission,
        branches: submission.branches.sort((a, b) => a.branch_order - b.branch_order),
      }))
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())

    return NextResponse.json({ data: submissions })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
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
    const branchName = normalizeBranchName(body?.branch_name, DEFAULT_BRANCH_NAME)
    const notes = typeof body?.request_notes === 'string' && body.request_notes.trim()
      ? body.request_notes.trim()
      : null

    if (!title) {
      return NextResponse.json({ error: 'Submission title is required' }, { status: 400 })
    }

    if (!fileUrl) {
      return NextResponse.json({ error: 'File URL is required' }, { status: 400 })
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
        branch_name: branchName,
        branch_notes: notes,
        branch_order: branchCount + 1,
        content_type: 'pdf',
        source_type: 'upload',
        cohort_id: cohortId,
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
