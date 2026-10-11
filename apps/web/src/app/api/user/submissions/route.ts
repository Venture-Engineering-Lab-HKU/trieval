import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { DEFAULT_BRANCH_NAME, normalizeBranchName } from '@/lib/workspace/branches'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'
import { formatVersionName } from '@/lib/versions/version-format'
import { parseDeckContentType } from '@/lib/workspace/materials'
import { workspaceCommand, workspaceRequestBody, workspaceWriteFailure } from '@/lib/workspace/write-command'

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
      const existing = submissionMap.get(submissionId)
      const branch = {
        branch_id: deck.deck_id,
        branch_name: formatVersionName(deck.branch_name, deck.branch_order),
        branch_order: deck.branch_order || 1,
        status: deck.status,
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
          latest_status: deck.status,
          latest_score: scoreSummary?.average_score ?? null,
          latest_score_at: scoreSummary?.latest_created_at ?? null,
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

    return NextResponse.json({ data: submissions })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  try {
    const body = await workspaceRequestBody(request)
    const contentType = parseDeckContentType(body.content_type)
    const result = await workspaceCommand(auth.supabase, 'create_workspace_material', { p_command: {
      kind: 'personal', title: typeof body.team_name === 'string' ? body.team_name.trim() : '',
      cohort_id: typeof body.cohort_id === 'string' ? body.cohort_id.trim() || null : null,
      version_name: normalizeBranchName(body.branch_name, DEFAULT_BRANCH_NAME),
      notes: typeof body.request_notes === 'string' ? body.request_notes.trim() || null : null,
      file_url: typeof body.file_url === 'string' ? body.file_url.trim() : '',
      requested_evaluation_mode: isRequestMode(body.requested_evaluation_mode) ? body.requested_evaluation_mode : 'ai',
      content_type: contentType === 'video' ? 'pdf' : contentType, source_type: 'upload',
    } }, 'version_id')
    return NextResponse.json({ success: true, submission_id: result.submission_id, branch_id: result.branch_id, version_id: result.version_id }, { status: 201 })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}
