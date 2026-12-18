import { NextRequest, NextResponse } from 'next/server'
import { rubricAccess } from '@/lib/workspace/blind-rubric/access'
import { readRubricBoard, runRubricBatch } from '@/lib/workspace/blind-rubric/server'

// The team's blind rubric study (lib/evaluation-agent/blind-rubric).
// GET: every startup's rubric scores, benchmark scores and rank correlations.
// POST { limit? }: scores the next few decks that still miss runs; call again
// until `remaining` is 0. Each call stays well inside the 300 s below.
export const maxDuration = 300

type RouteParams = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id } = await params
  const access = await rubricAccess(request, id)
  if ('response' in access) return access.response
  try {
    return NextResponse.json({ rubric: await readRubricBoard(access.db, id) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[blind-rubric] read failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Failed to load the rubric scores' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id } = await params
  const access = await rubricAccess(request, id)
  if ('response' in access) return access.response
  const body = await request.json().catch(() => ({})) as { limit?: unknown }
  try {
    const result = await runRubricBatch(access.db, id, { userId: access.userId, limit: typeof body.limit === 'number' ? body.limit : undefined })
    return NextResponse.json(result)
  } catch (error) {
    console.error('[blind-rubric] run failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Rubric scoring failed. Try again.' }, { status: 500 })
  }
}
