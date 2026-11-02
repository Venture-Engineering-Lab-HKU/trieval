import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/server-auth'
import { CALLBACK_PATH, CLIENT_PATH, MCP_URL, OAUTH_COOKIE, publicOrigin, readPending, tokenRequest, writeConnection } from '@/lib/workspace/submissions/intelligence/crunchbase-oauth'
import { CrunchbaseOAuthError, oauthFailureCode } from '@/lib/workspace/submissions/intelligence/crunchbase-errors'

export const maxDuration = 30
export async function GET(request: NextRequest) {
  const origin = publicOrigin(request)
  let returnTo = '/user/submissions', outcome = 'failed', stage = 'state'
  const reference = crypto.randomUUID()
  let connection = null
  try {
    const pending = readPending(request.cookies.get(OAUTH_COOKIE)?.value, request.nextUrl.searchParams.get('state'), origin)
    returnTo = pending.returnTo
    stage = 'authorization'
    if (request.nextUrl.searchParams.has('error')) throw new CrunchbaseOAuthError(oauthFailureCode(request.nextUrl.searchParams.get('error')))
    const code = request.nextUrl.searchParams.get('code')
    if (!code || code.length > 4096) throw new CrunchbaseOAuthError('invalid_grant')
    stage = 'account'
    const db = createServiceRoleClient()
    if (!db) throw new CrunchbaseOAuthError('account_unavailable', 503)
    const { data, error } = await db.from('profiles').select('user_id,is_active').eq('user_id', pending.userId).maybeSingle()
    if (error || !data?.is_active || data.user_id !== pending.userId) throw new CrunchbaseOAuthError('account_unavailable', 403)
    stage = 'token'
    const tokens = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: pending.verifier,
      client_id: `${origin}${CLIENT_PATH}`, redirect_uri: `${origin}${CALLBACK_PATH}`, resource: MCP_URL })
    connection = { userId: pending.userId, origin, accessToken: tokens.access_token, refreshToken: tokens.refresh_token || null,
      expiresAt: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : null, connectedAt: new Date().toISOString() }
    outcome = 'connected'
  } catch (error) {
    outcome = error instanceof CrunchbaseOAuthError ? error.reason : 'failed'
    console.error('[crunchbase-oauth]', { reference, stage, outcome, status: error instanceof CrunchbaseOAuthError ? error.status : 503 })
  }
  const destination = new URL(returnTo, origin)
  destination.searchParams.set('crunchbase', outcome)
  if (outcome !== 'connected') destination.searchParams.set('crunchbase_reference', reference)
  const response = NextResponse.redirect(destination, 303)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  response.cookies.set(OAUTH_COOKIE, '', { path: '/api/user/integrations/crunchbase', maxAge: 0 })
  if (connection) {
    try { writeConnection(response, connection) }
    catch {
      destination.searchParams.set('crunchbase', 'connection_unavailable'); destination.searchParams.set('crunchbase_reference', reference)
      response.headers.set('Location', destination.href)
      console.error('[crunchbase-oauth]', { reference, stage: 'cookie', outcome: 'connection_unavailable', status: 503 })
    }
  }
  return response
}
