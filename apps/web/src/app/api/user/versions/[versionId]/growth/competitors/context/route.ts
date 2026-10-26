import { NextRequest, NextResponse } from 'next/server'
import { emptyStartupContext, startupContextSchema } from '@/lib/workspace/submissions/growth/contracts'
import { growthAccess, growthFailure, GrowthError } from '@/lib/workspace/submissions/growth/server'

// Reuse existing structured deck evidence. No material is downloaded and no model is called.
export async function GET(request: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const { data, error } = await auth.supabase.from('evaluation_evidence')
      .select('structured_evidence,evaluation_jobs!inner(status,created_at)').eq('deck_id', versionId)
      .eq('evaluation_jobs.status', 'completed').order('created_at', { ascending: false }).order('evidence_id', { ascending: false }).limit(1)
    if (error) throw new GrowthError('The submission summary could not be read. Enter a short business description to continue.')
    const evidence = data?.[0]?.structured_evidence as Record<string, unknown> | undefined
    const value = (key: string, max: number) => typeof evidence?.[key] === 'string' && !/^(unknown|not stated|not available|n\/a)$/i.test(evidence[key].trim()) ? evidence[key].slice(0, max) : ''
    const context = startupContextSchema.parse({ ...emptyStartupContext(), name: value('startup_name', 120),
      description: value('summary', 1800), customer: '', market: value('market', 350) })
    return NextResponse.json({ context }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return growthFailure(error) }
}
