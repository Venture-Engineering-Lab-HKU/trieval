import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { startupContextSchema, searchRecordSchema, researchResultSchema } from '@/lib/workspace/submissions/growth/contracts'
import { growthAccess, growthBody, growthCommand, growthFailure, GrowthError } from '@/lib/workspace/submissions/growth/server'
import { discoverCompetitors, researchConfiguration } from '@/lib/workspace/submissions/growth/research-provider'

export const maxDuration = 180
type Context = { params: Promise<{ versionId: string }> }
export async function GET(request: NextRequest, { params }: Context) {
  const { versionId } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const { data, error } = await auth.supabase.from('submission_competitor_searches').select('*').eq('deck_id', versionId).order('started_at', { ascending: false }).limit(5)
    if (error) throw new GrowthError('Saved research is unavailable. Try again or contact your workspace administrator.')
    const searches = z.array(searchRecordSchema).parse(data)
    return NextResponse.json({ searches, configured: researchConfiguration() }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return growthFailure(error) }
}
export async function POST(request: NextRequest, { params }: Context) {
  const { versionId } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  let requestId: string | null = null
  try {
    const body = z.object({ requestId: z.string().uuid(), context: startupContextSchema.refine(value => value.description.length >= 20, 'Describe the product, problem and customer in at least 20 characters.') }).strict().parse(await growthBody(request))
    if (!researchConfiguration()) throw new GrowthError('Automatic competitor research is not enabled on this deployment. You can still save comparisons manually.')
    const claim = await growthCommand(auth.supabase, 'start_submission_competitor_search', { p_deck: versionId, p_request: body.requestId, p_context: body.context })
    const claimedSearch = searchRecordSchema.parse(claim.search)
    if (claimedSearch.deck_id !== versionId || claimedSearch.request_id !== body.requestId) throw new GrowthError('Research acknowledgement unavailable. Reload saved research.', 503, 'unknown')
    if (claim.claimed === false) return NextResponse.json({ search: claimedSearch })
    if (claim.claimed !== true) throw new GrowthError('Research acknowledgement unavailable. Reload saved research.', 503, 'unknown')
    requestId = body.requestId
    const result = researchResultSchema.parse(await discoverCompetitors(body.context, requestId))
    const saved = await growthCommand(auth.supabase, 'finish_submission_competitor_search', { p_request: requestId, p_result: result, p_error: null })
    const search = searchRecordSchema.parse(saved)
    return NextResponse.json({ search })
  } catch (error) {
    if (requestId) {
      try {
        await growthCommand(auth.supabase, 'finish_submission_competitor_search', { p_request: requestId, p_result: null, p_error: 'Research did not complete. Saved comparisons were retained. You can try again after the research cooldown.' })
      } catch { /* Unknown commit/lease outcome: the client must reload; no compensation. */ }
    }
    return growthFailure(error)
  }
}
