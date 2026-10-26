import { NextRequest, NextResponse } from 'next/server'
import { growthAccess, growthFailure } from '@/lib/workspace/submissions/growth/server'
import { readSubmissionContext } from '@/lib/workspace/submissions/growth/submission-context'

// Reuse existing structured deck evidence. No material is downloaded and no model is called.
export async function GET(request: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const context = await readSubmissionContext(auth.supabase, versionId)
    return NextResponse.json({ context }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return growthFailure(error) }
}
