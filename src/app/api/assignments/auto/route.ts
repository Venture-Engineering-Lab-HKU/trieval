import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const { deck_id } = await request.json()

    // Get deck details
    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('team_id, version')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    // Get judges who already evaluated the other version of this team
    const { data: conflictingAssignments } = await db
      .from('assignments')
      .select(`
        judge_id,
        decks!inner (
          team_id,
          version
        )
      `)
      .eq('decks.team_id', deck.team_id)
      .neq('decks.version', deck.version)

    const conflictingJudges = conflictingAssignments?.map(a => a.judge_id) || []

    // Get available judges with workload balancing (target: 55-56 per judge)
    const TARGET_WORKLOAD = 55
    const MAX_WORKLOAD = 56

    let judgesQuery = db
      .from('judges')
      .select('judge_id, current_workload')
      .lt('current_workload', MAX_WORKLOAD)
      .order('current_workload', { ascending: true })

    if (conflictingJudges.length > 0) {
      const quotedJudgeIds = conflictingJudges.map((judgeId) => `"${judgeId}"`).join(',')
      judgesQuery = judgesQuery.not('judge_id', 'in', `(${quotedJudgeIds})`)
    }

    const { data: judges, error: judgesError } = await judgesQuery

    if (judgesError || !judges || judges.length < PANEL_NAMES.length) {
      return NextResponse.json({ error: 'Not enough available judges with capacity' }, { status: 400 })
    }

    // Select 3 judges with lowest workload, prioritizing those under target
    const selectedJudges = judges
      .sort((a, b) => {
        // Prioritize judges under target workload
        const aUnderTarget = a.current_workload < TARGET_WORKLOAD
        const bUnderTarget = b.current_workload < TARGET_WORKLOAD

        if (aUnderTarget && !bUnderTarget) return -1
        if (!aUnderTarget && bUnderTarget) return 1

        // If both are under or both are over target, sort by workload
        return a.current_workload - b.current_workload
      })
      .slice(0, PANEL_NAMES.length)

    // Create assignments
    const assignments = selectedJudges.map((judge, index) => ({
      deck_id,
      judge_id: judge.judge_id,
      panel_name: PANEL_NAMES[index],
      status: 'pending'
    }))

    const { error: assignError } = await db
      .from('assignments')
      .insert(assignments)

    if (assignError) {
      return NextResponse.json({ error: 'Failed to create assignments' }, { status: 500 })
    }

    // Update judge workloads
    for (const judge of selectedJudges) {
      await db
        .from('judges')
        .update({ current_workload: judge.current_workload + 1 })
        .eq('judge_id', judge.judge_id)
    }

    // Update deck status
    await db
      .from('decks')
      .update({ status: 'assigned' })
      .eq('deck_id', deck_id)

    return NextResponse.json({
      success: true,
      assigned_judges: selectedJudges.length,
      workload_status: selectedJudges.map(j => ({
        judge_id: j.judge_id,
        new_workload: j.current_workload + 1
      }))
    })
  } catch (error) {
    console.error('Auto-assignment error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
