import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/server-auth'
import { isToken } from '@/lib/workspace/competition/rules'
import { createUpload, readCompetition, SubmitError } from '@/lib/workspace/competition/submit-server'

// POST { size, type }: a one-time address to upload one PDF straight to storage.
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params
    const db = createServiceRoleClient()
    if (!db) throw new SubmitError('Submissions are unavailable right now.', 503)
    const row = isToken(token) ? await readCompetition(db, token) : null
    if (!row) throw new SubmitError('This submit link is not valid.', 404)
    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    return NextResponse.json(await createUpload(db, row, body.size, body.type))
  } catch (error) {
    if (error instanceof SubmitError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[submit-link] upload', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Upload is unavailable. Try again.' }, { status: 500 })
  }
}
