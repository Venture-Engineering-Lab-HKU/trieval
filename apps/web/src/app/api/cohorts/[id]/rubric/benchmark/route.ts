import { NextRequest, NextResponse } from 'next/server'
import { rubricAccess } from '@/lib/workspace/blind-rubric/access'
import { importBenchmarkScores, type BenchmarkInputRow } from '@/lib/workspace/blind-rubric/server'

// POST { source, scale?, rows: [{ ref? | startup? | deckId?, scores: { key: number }, recommended?, comment? }] }
// Saves human scores (for example a programme judge's sheet) for the team's
// latest decks, so the Rubric tab can compare them with the AI. Re-importing
// the same source replaces its scores.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await rubricAccess(request, id)
  if ('response' in access) return access.response
  const body = await request.json().catch(() => null) as { source?: unknown; scale?: unknown; rows?: unknown } | null
  const source = typeof body?.source === 'string' ? body.source.trim().slice(0, 120) : ''
  if (!source) return NextResponse.json({ error: 'Name the source of the scores.' }, { status: 400 })
  if (!Array.isArray(body?.rows) || !body.rows.length || body.rows.length > 2000) return NextResponse.json({ error: 'Send 1 to 2,000 rows.' }, { status: 400 })
  const rows = (body.rows as unknown[]).filter((row): row is BenchmarkInputRow => Boolean(row && typeof row === 'object' && (row as BenchmarkInputRow).scores && typeof (row as BenchmarkInputRow).scores === 'object'))
  try {
    const result = await importBenchmarkScores(access.db, id, { source, scale: typeof body?.scale === 'string' ? body.scale.slice(0, 120) : null, rows, userId: access.userId })
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('[blind-rubric] benchmark import failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Saving the scores failed. Try again.' }, { status: 500 })
  }
}
