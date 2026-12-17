import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/server-auth'
import { kickEvaluationQueue } from '@/lib/evaluation-agent/dispatch'

export const maxDuration = 300

/**
 * POST /api/evaluations/queue
 * Scoring-queue worker. Supabase pg_cron calls it every minute while work is
 * waiting (migration 54), with the bearer token kept in Supabase Vault. The
 * worker run starts after the response, so the caller never waits on scoring.
 * It only runs evaluations people already queued, at most the configured
 * number at once, so a repeated call cannot add work or cost.
 */
export async function POST(request: NextRequest) {
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Scoring queue is not configured' }, { status: 503 })

  const header = request.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : ''
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: matches, error } = await db.rpc('evaluation_queue_token_matches', { p_token: token })
  if (error) return NextResponse.json({ error: 'Scoring queue unavailable' }, { status: 503 })
  if (matches !== true) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  kickEvaluationQueue(db)
  return NextResponse.json({ success: true, message: 'Scoring queue worker started.' }, { status: 202 })
}
