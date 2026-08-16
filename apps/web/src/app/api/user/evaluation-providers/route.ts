import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { getExecutionEngineAvailability } from '@/lib/evaluation-agent/execution-provider'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  return NextResponse.json({ data: getExecutionEngineAvailability() })
}
