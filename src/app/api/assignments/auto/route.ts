import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export async function POST(request: NextRequest) {
  try {
    const { deck_id } = await request.json()

    // Get deck details
    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .select('team_id, version')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    // Get judges who already evaluated the other version of this team
    const { data: conflictingAssignments } = await supabase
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

    const { data: judges, error: judgesError } = await supabase
      .from('judges')
      .select('judge_id, current_workload')
      .not('judge_id', 'in', `(${conflictingJudges.join(',')})`)
      .lt('current_workload', MAX_WORKLOAD)
      .order('current_workload', { ascending: true })

    if (judgesError || !judges || judges.length < 5) {
      return NextResponse.json({ error: 'Not enough available judges with capacity' }, { status: 400 })
    }

    // Select 5 judges with lowest workload, prioritizing those under target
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
      .slice(0, 5)

    // Create assignments
    const assignments = selectedJudges.map(judge => ({
      deck_id,
      judge_id: judge.judge_id,
      status: 'pending'
    }))

    const { error: assignError } = await supabase
      .from('assignments')
      .insert(assignments)

    if (assignError) {
      return NextResponse.json({ error: 'Failed to create assignments' }, { status: 500 })
    }

    // Update judge workloads
    for (const judge of selectedJudges) {
      await supabase
        .from('judges')
        .update({ current_workload: judge.current_workload + 1 })
        .eq('judge_id', judge.judge_id)
    }

    // Update deck status
    await supabase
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