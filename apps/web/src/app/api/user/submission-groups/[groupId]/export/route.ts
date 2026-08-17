import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { formatVersionName } from '@/lib/versions/version-format'

type ExportRecord = {
  group_id: string
  group_title: string
  team_name: string
  track: string | null
  deck_id: string
  version_name: string
  status: string
  content_type: string | null
  submitted_at: string
  latest_job: Record<string, unknown> | null
  latest_report: Record<string, unknown> | null
  reports: Record<string, unknown>[]
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function latestByDeck<T extends { deck_id?: string | null; created_at?: string | null }>(rows: T[]) {
  const result = new Map<string, T>()
  for (const row of rows) {
    if (!row.deck_id) continue
    const current = result.get(row.deck_id)
    if (!current || new Date(row.created_at || 0).getTime() > new Date(current.created_at || 0).getTime()) {
      result.set(row.deck_id, row)
    }
  }
  return result
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const { groupId } = await params
    const format = new URL(request.url).searchParams.get('format') === 'json' ? 'json' : 'csv'
    const db = auth.supabase

    const { data: group, error: groupError } = await db
      .from('submission_groups')
      .select('submission_group_id, owner_user_id, cohort_id, title, submission_method, metadata, created_at, updated_at')
      .eq('submission_group_id', groupId)
      .eq('owner_user_id', auth.user.id)
      .single()

    if (groupError || !group) {
      return NextResponse.json({ error: 'Submission group not found' }, { status: 404 })
    }

    const { data: decks, error: decksError } = await db
      .from('decks')
      .select('deck_id, team_id, status, content_type, branch_name, branch_order, created_at, teams(team_name, track)')
      .eq('submission_group_id', groupId)
      .eq('submitted_by_user_id', auth.user.id)
      .order('created_at', { ascending: true })

    if (decksError) {
      return NextResponse.json({ error: 'Could not load grouped submissions' }, { status: 500 })
    }

    const deckIds = (decks || []).map((deck) => deck.deck_id)
    const [{ data: jobs }, { data: reports }] = deckIds.length > 0
      ? await Promise.all([
          db.from('evaluation_jobs')
            .select('job_id, deck_id, status, current_step, evaluation_depth, evaluation_profile_id, created_at, started_at, completed_at, error_message')
            .in('deck_id', deckIds)
            .order('created_at', { ascending: false }),
          db.from('evaluation_reports')
            .select('report_id, job_id, deck_id, average_score, pass_count, reviewer_count, pass_rate, decision, criteria_averages, strengths, concerns, recommendations, created_at')
            .in('deck_id', deckIds)
            .order('created_at', { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }]

    const latestJobs = latestByDeck((jobs || []) as Array<{ deck_id?: string; created_at?: string } & Record<string, unknown>>)
    const latestReports = latestByDeck((reports || []) as Array<{ deck_id?: string; created_at?: string } & Record<string, unknown>>)
    const reportsByDeck = new Map<string, Record<string, unknown>[]>()
    for (const report of (reports || []) as Array<Record<string, unknown>>) {
      const deckId = typeof report.deck_id === 'string' ? report.deck_id : null
      if (!deckId) continue
      reportsByDeck.set(deckId, [...(reportsByDeck.get(deckId) || []), report])
    }

    const records: ExportRecord[] = (decks || []).map((deck) => {
      const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
      return {
        group_id: group.submission_group_id,
        group_title: group.title,
        team_name: team?.team_name || 'Untitled submission',
        track: team?.track || null,
        deck_id: deck.deck_id,
        version_name: formatVersionName(deck.branch_name, deck.branch_order),
        status: deck.status,
        content_type: deck.content_type || null,
        submitted_at: deck.created_at,
        latest_job: latestJobs.get(deck.deck_id) || null,
        latest_report: latestReports.get(deck.deck_id) || null,
        reports: reportsByDeck.get(deck.deck_id) || [],
      }
    })

    const filenameBase = `trieval-${group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'submission-group'}`
    if (format === 'json') {
      return new NextResponse(JSON.stringify({
        group,
        records,
        exported_at: new Date().toISOString(),
      }, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filenameBase}.json"`,
          'Cache-Control': 'private, no-store',
        },
      })
    }

    const headers = [
      'group_id', 'group_title', 'team_name', 'track', 'deck_id', 'version',
      'submission_status', 'content_type', 'submitted_at', 'job_status',
      'job_step', 'evaluation_depth', 'score', 'decision', 'reviewer_count',
      'report_count', 'completed_at', 'error_message',
    ]
    const lines = [headers.join(',')]
    for (const record of records) {
      const job = record.latest_job || {}
      const report = record.latest_report || {}
      lines.push([
        record.group_id,
        record.group_title,
        record.team_name,
        record.track,
        record.deck_id,
        record.version_name,
        record.status,
        record.content_type,
        record.submitted_at,
        job.status,
        job.current_step,
        job.evaluation_depth,
        report.average_score,
        report.decision,
        report.reviewer_count,
        record.reports.length,
        job.completed_at,
        job.error_message,
      ].map(csvCell).join(','))
    }

    return new NextResponse(`${lines.join('\n')}\n`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filenameBase}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Could not export submission group' }, { status: 500 })
  }
}
