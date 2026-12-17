import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/server-auth'
import { isToken, readEntryInput } from '@/lib/workspace/competition/rules'
import { publicCompetition, readCompetition, readPublicEntry, submitEntry, SubmitError } from '@/lib/workspace/competition/submit-server'

// Public founder submit link (no account). GET: the competition, and the
// founder's own entry when ?entry=<their replace token>. POST: save a deck.

// A submit starts a scoring-queue run after the response (dispatch.ts), so the
// route gets the same 300 s as the other scoring routes: a deck that is still
// scoring when the function stops waits ~10 minutes for the queue to retry it.
export const maxDuration = 300

type RouteParams = { params: Promise<{ token: string }> }

const failure = (error: unknown) => error instanceof SubmitError
  ? NextResponse.json({ error: error.message }, { status: error.status })
  : (console.error('[submit-link]', error instanceof Error ? error.message : error), NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 }))

async function competition(params: RouteParams['params']) {
  const { token } = await params
  const db = createServiceRoleClient()
  if (!db) throw new SubmitError('Submissions are unavailable right now.', 503)
  const row = isToken(token) ? await readCompetition(db, token) : null
  if (!row) throw new SubmitError('This submit link is not valid.', 404)
  return { db, row }
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { db, row } = await competition(params)
    const editToken = request.nextUrl.searchParams.get('entry')
    const entry = isToken(editToken) ? await readPublicEntry(db, row, editToken) : null
    return NextResponse.json({ competition: publicCompetition(row), entry }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { db, row } = await competition(params)
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') throw new SubmitError('Fill in the form.')
    const editToken = (body as Record<string, unknown>).editToken
    const replacing = isToken(editToken)
    const read = readEntryInput(body as Record<string, unknown>, row.tracks ?? [], row.cohort_id, replacing)
    if ('error' in read) throw new SubmitError(read.error)
    const result = await submitEntry(db, row, read.entry, replacing ? editToken : null)
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    return failure(error)
  }
}
