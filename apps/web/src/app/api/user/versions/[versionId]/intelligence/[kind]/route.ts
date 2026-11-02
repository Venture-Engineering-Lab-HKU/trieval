import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { growthAccess, growthBody, GrowthError } from '@/lib/workspace/submissions/growth/server'
import { readSubmissionSource } from '@/lib/workspace/submissions/growth/submission-context'
import { readResearchQuery, submissionQuery } from '@/lib/workspace/submissions/intelligence/submission-query'
import { companyProviderSchema, discoveryKindSchema, inquirySchema, snapshotSchema, type DiscoveryKind } from '@/lib/workspace/submissions/intelligence/contracts'
import { readConnection, usableConnection, writeConnection, type CrunchbaseConnection } from '@/lib/workspace/submissions/intelligence/crunchbase-oauth'
import { findCompanies } from '@/lib/workspace/submissions/intelligence/companies'
import { findWebCompanies, webCompanySearchAvailable } from '@/lib/workspace/submissions/intelligence/web-companies'
import { findPrograms } from '@/lib/workspace/submissions/intelligence/programs'
import { IntelligenceError } from '@/lib/workspace/submissions/intelligence/errors'
import { claimedState, readDiscovery, saveDiscovery } from '@/lib/workspace/submissions/intelligence/persistence'

export const maxDuration = 180
type Context = { params: Promise<{ versionId: string; kind: string }> }
const headers = { 'Cache-Control': 'private, no-store' }
function failure(error: unknown) {
  const known = error instanceof IntelligenceError || error instanceof GrowthError
  return NextResponse.json({ error: known ? error.message : error instanceof z.ZodError ? 'The research request was not valid. Reload and try again.' : 'The search was interrupted. Reload saved results before retrying.',
    code: error instanceof IntelligenceError ? error.code : 'unavailable' }, { status: known ? error.status : error instanceof z.ZodError ? 400 : 503, headers })
}
export async function GET(request: NextRequest, { params }: Context) {
  const { versionId, kind: rawKind } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const kind = discoveryKindSchema.parse(rawKind)
    const { state } = await readDiscovery(auth.supabase, versionId, kind)
    let query = ''
    try { query = submissionQuery(await readSubmissionSource(auth.supabase, versionId)) }
    catch { /* Saved research remains readable. POST resolves material or returns an actionable context error. */ }
    return NextResponse.json({ state, query, connected: !!readConnection(request, auth.user.id),
      available: kind === 'companies' ? webCompanySearchAvailable() : !!process.env.TAVILY_API_KEY,
      crunchbaseAvailable: !!process.env.SUPABASE_SERVICE_ROLE_KEY }, { headers })
  } catch (error) { return failure(error) }
}
export async function POST(request: NextRequest, { params }: Context) {
  const { versionId, kind: rawKind } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  let kind: DiscoveryKind | null = null, requestId: string | null = null, connection: CrunchbaseConnection | null = null
  try {
    kind = discoveryKindSchema.parse(rawKind)
    // Old clients may still send a query, but the submission is the source of truth.
    const body = z.object({ requestId: z.string().uuid(), query: inquirySchema.optional(), provider: companyProviderSchema.default('web') }).strict().parse(await growthBody(request))
    if (kind === 'programs' && body.provider !== 'web') throw new IntelligenceError('Program research uses organizer websites.', 400)
    const current = await readDiscovery(auth.supabase, versionId, kind)
    if (current.state.attempt?.requestId === body.requestId) {
      return NextResponse.json({ state: current.state }, { headers })
    }
    if (kind === 'companies' && body.provider === 'crunchbase') {
      connection = readConnection(request, auth.user.id)
      if (!connection) throw new IntelligenceError('Connect your Crunchbase account to use this optional source, or choose Web research.', 409, 'reconnect')
    } else if (kind === 'companies' ? !webCompanySearchAvailable() : !process.env.TAVILY_API_KEY) {
      throw new IntelligenceError('Web research is not configured on this deployment. Your saved results are still available.', 503, 'configuration')
    }
    await saveDiscovery(auth.supabase, versionId, kind, current, claimedState(current.state, body.requestId, auth.user.id))
    requestId = body.requestId
    const query = await readResearchQuery(auth.supabase, versionId)
    // Refresh credentials only after a successful claim, never for a duplicate request.
    if (connection) connection = await usableConnection(connection)
    const result = kind === 'programs' ? await findPrograms(query) : body.provider === 'crunchbase'
      ? await findCompanies(query, connection!.accessToken) : await findWebCompanies(query)
    const snapshot = snapshotSchema.parse({ requestId, kind, query, checkedAt: new Date().toISOString(),
      companies: 'companies' in result ? result.companies : [], programs: 'programs' in result ? result.programs : [],
      notices: result.notices, consumedTokens: 'consumedTokens' in result ? result.consumedTokens : null, provider: body.provider })
    const latest = await readDiscovery(auth.supabase, versionId, kind)
    if (latest.state.attempt?.requestId !== requestId) throw new IntelligenceError('Another search replaced this request. Reload its results.', 409)
    const state = { ...latest.state, snapshot, attempt: { ...latest.state.attempt, status: 'completed' as const, error: null } }
    await saveDiscovery(auth.supabase, versionId, kind, latest, state)
    const response = NextResponse.json({ state }, { headers })
    if (connection) writeConnection(response, connection)
    return response
  } catch (error) {
    if (kind && requestId) {
      try {
        const latest = await readDiscovery(auth.supabase, versionId, kind)
        // A lost success acknowledgement must not be overwritten with a failed state.
        if (latest.state.attempt?.requestId === requestId && latest.state.attempt.status === 'running') {
          await saveDiscovery(auth.supabase, versionId, kind, latest, { ...latest.state,
            attempt: { ...latest.state.attempt, status: 'failed', error: error instanceof IntelligenceError || error instanceof GrowthError ? error.message : 'Search results could not be saved. Reload before retrying.' } })
        }
      } catch { /* Keep an unknown save outcome intact. GET resolves it without another provider call. */ }
    }
    const response = failure(error)
    if (error instanceof IntelligenceError && error.code === 'reconnect') writeConnection(response, null)
    else if (connection) writeConnection(response, connection)
    return response
  }
}
