import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { runCompetitionMaterialCleanup } from '@/lib/workspace/material-retention'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
function isCronRequest(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function runCleanup() {
  const db = createServiceRoleClient()
  if (!db) {
    return NextResponse.json({ error: 'Deck clean-up needs SUPABASE_SERVICE_ROLE_KEY on the server' }, { status: 503 })
  }
  try {
    return NextResponse.json(await runCompetitionMaterialCleanup(db))
  } catch (error) {
    console.error('[deck-retention] clean-up failed', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Deck clean-up failed' }, { status: 500 })
  }
}

// GET /api/admin/deck-retention: the daily Vercel Cron run (vercel.json).
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Set CRON_SECRET to enable the daily deck clean-up' }, { status: 503 })
  }
  if (!isCronRequest(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runCleanup()
}

// POST /api/admin/deck-retention: a super admin runs the clean-up now.
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  return runCleanup()
}
