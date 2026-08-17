import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, requireRole, adminRoles } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { assertCohortOwnership, getAdminCohortIds } from '@/lib/workspace/cohort-utils'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'
import { parseDeckContentType } from '@/lib/workspace/materials'

type RelatedTeam = { team_name?: string | null } | Array<{ team_name?: string | null }> | null
type RelatedCohort = { name?: string | null } | Array<{ name?: string | null }> | null
type RelatedVideoAsset = {
  source_url?: string | null
  source_type?: string | null
  provider?: string | null
} | Array<{
  source_url?: string | null
  source_type?: string | null
  provider?: string | null
}> | null

type DeckApiRow = {
  deck_id: string
  cohort_id?: string | null
  version?: string | null
  branch_name?: string | null
  branch_order?: number | null
  status: string
  file_url?: string | null
  content_type?: string | null
  source_type?: string | null
  requested_evaluation_mode?: string | null
  request_notes?: string | null
  requested_at?: string | null
  created_at: string
  teams?: RelatedTeam
  cohorts?: RelatedCohort
  video_assets?: RelatedVideoAsset
}

function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function parseNonNegativeInt(value: string | null): number | null {
  if (value === null) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) return null
  return parsed
}

function parsePositiveInt(value: string | null): number | null {
  const parsed = parseNonNegativeInt(value)
  return parsed && parsed > 0 ? parsed : null
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const searchParams = new URL(request.url).searchParams
    const requestedCohortId = searchParams.get('cohort_id')
    const limit = parsePositiveInt(searchParams.get('limit'))
    const offset = parseNonNegativeInt(searchParams.get('offset')) ?? 0

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .single()

    if (profileError || !profile?.is_active) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const role = normalizeAppRole(profile.role)
    let cohortIds: string[] | null = null
    let includeOwnSubmissions = false
    if (requestedCohortId) {
      if (role !== 'super_admin') {
        const [{ data: member }, owned] = await Promise.all([
          db
            .from('cohort_members')
            .select('cohort_member_id')
            .eq('cohort_id', requestedCohortId)
            .eq('user_id', auth.user.id)
            .maybeSingle(),
          assertCohortOwnership(requestedCohortId, auth.user.id, db),
        ])
        if (!member && !owned) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }
      }
      cohortIds = [requestedCohortId]
    } else if (role !== 'super_admin') {
      const managedCohortIds = await getAdminCohortIds(auth.user.id, role, db)
      const { data: memberships } = await db
        .from('cohort_members')
        .select('cohort_id')
        .eq('user_id', auth.user.id)

      cohortIds = Array.from(new Set([
        ...(managedCohortIds ?? []),
        ...(memberships ?? []).map((row) => row.cohort_id).filter(Boolean),
      ]))
      includeOwnSubmissions = true
    }

    let query = db
      .from('decks')
      .select(`
        deck_id,
        cohort_id,
        version,
        branch_name,
        branch_order,
        status,
        file_url,
        content_type,
        source_type,
        requested_evaluation_mode,
        request_notes,
        requested_at,
        created_at,
        teams (
          team_name
        ),
        cohorts (
          name
        ),
        video_assets (
          source_url,
          source_type,
          provider
        )
      `)
      .order('created_at', { ascending: false })

    if (cohortIds && includeOwnSubmissions) {
      if (cohortIds.length > 0) {
        query = query.or(`cohort_id.in.(${cohortIds.join(',')}),submitted_by_user_id.eq.${auth.user.id}`)
      } else {
        query = query.eq('submitted_by_user_id', auth.user.id)
      }
    } else if (cohortIds) {
      query = query.in('cohort_id', cohortIds)
    }

    if (limit) {
      query = query.range(offset, offset + limit - 1)
    }

    const { data: decks, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const rows = (decks ?? []) as DeckApiRow[]
    const { data: evaluationJobs } = rows.length > 0
      ? await db
        .from('evaluation_jobs')
        .select('job_id, deck_id, status, current_step, created_at')
        .in('deck_id', rows.map((deck) => deck.deck_id))
        .order('created_at', { ascending: false })
      : { data: [] }
    const latestJobByDeckId = new Map<string, { job_id: string; status: string; current_step: string | null }>()
    for (const job of evaluationJobs || []) {
      if (!latestJobByDeckId.has(job.deck_id)) latestJobByDeckId.set(job.deck_id, job)
    }
    const summaries = await fetchAdminDeckEvaluationSummaries(db, rows.map((deck) => deck.deck_id))

    const enriched = rows.map((deck) => {
      const team = asSingle(deck.teams)
      const cohort = asSingle(deck.cohorts)
      const videoAsset = asSingle(deck.video_assets)
      const summary = summaries.get(deck.deck_id)
      const latestJob = latestJobByDeckId.get(deck.deck_id)
      const displayStatus = latestJob?.status === 'queued' || latestJob?.status === 'running'
        ? 'evaluating'
        : latestJob?.status === 'completed' || latestJob?.status === 'partial'
          ? 'completed'
          : latestJob?.status === 'failed'
            ? 'failed'
            : deck.status
      const pitchVideoUrl =
        videoAsset?.source_url ||
        (deck.content_type === 'video' && deck.source_type === 'external_url' ? deck.file_url : null)

      return {
        ...deck,
        status: displayStatus,
        evaluation_job_id: latestJob?.job_id ?? null,
        evaluation_job_status: latestJob?.status ?? null,
        evaluation_job_step: latestJob?.current_step ?? null,
        cohort_name: cohort?.name ?? null,
        team_name: team?.team_name ?? null,
        pitch_video_url: pitchVideoUrl,
        pitch_video_status: pitchVideoUrl ? 'submitted' : 'missing',
        average_score: summary?.average_score ?? null,
        scale_max: summary?.scale_max ?? null,
        evaluation_count: summary?.evaluation_count ?? null,
        pass_rate: summary?.pass_rate ?? null,
        latest_report_at: summary?.latest_created_at ?? null,
        evaluation_source: summary?.source ?? null,
      }
    })

    return NextResponse.json(enriched)
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const body = await request.json()
    const { team_name, version, file_url, content_type } = body

    // Create or get team
    const { data: existingTeam } = await db
      .from('teams')
      .select('team_id')
      .eq('team_name', team_name)
      .single()

    let teamId: string

    if (existingTeam) {
      teamId = existingTeam.team_id
    } else {
      const { data: newTeam, error: teamError } = await db
        .from('teams')
        .insert({ team_name })
        .select('team_id')
        .single()

      if (teamError || !newTeam) {
        return NextResponse.json({ error: 'Failed to create team' }, { status: 500 })
      }
      teamId = newTeam.team_id
    }

    // Create deck record
    const { data: deck, error: deckError } = await db
      .from('decks')
      .insert({
        team_id: teamId,
        version,
        file_url,
        status: 'uploaded',
        content_type: parseDeckContentType(content_type),
        source_type: 'upload',
      })
      .select()
      .single()

    if (deckError) {
      return NextResponse.json({ error: deckError.message }, { status: 500 })
    }

    return NextResponse.json(deck)
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
