import { NextRequest, NextResponse } from 'next/server'
import { isControlledDocumentRepresentation } from '@trieval/evaluation-contracts'
import { createServiceRoleClient } from '@/lib/server-auth'
import { prepareControlledRepresentation } from '@/lib/media/controlled-representations'

export const runtime = 'nodejs'

function authorized(request: NextRequest) {
  const secret = process.env.TRIEVAL_WORKER_CONTROL_SECRET
  return Boolean(secret) && request.headers.get('authorization') === `Bearer ${secret}`
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  const body = await request.json().catch(() => ({})) as { preparation_job_id?: string }
  if (!body.preparation_job_id) return NextResponse.json({ error: 'preparation_job_id is required' }, { status: 400 })

  const { data: job, error } = await db
    .from('deck_representation_jobs')
    .select('preparation_job_id, deck_id, requested_by_user_id, representation_id, representation_version, status')
    .eq('preparation_job_id', body.preparation_job_id)
    .single()
  if (error || !job) return NextResponse.json({ error: 'Preparation job not found' }, { status: 404 })
  if (!['leased', 'running'].includes(job.status)) {
    return NextResponse.json({ error: `Preparation job is not leased: ${job.status}` }, { status: 409 })
  }
  if (!isControlledDocumentRepresentation(job.representation_id)) {
    return NextResponse.json({ error: 'Unsupported controlled representation' }, { status: 422 })
  }

  try {
    const artifact = await prepareControlledRepresentation({
      db,
      deckId: job.deck_id,
      requestedByUserId: job.requested_by_user_id,
      representation: job.representation_id,
    })
    return NextResponse.json({ artifact_id: artifact.artifact_id })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Representation preparation failed' }, { status: 422 })
  }
}
