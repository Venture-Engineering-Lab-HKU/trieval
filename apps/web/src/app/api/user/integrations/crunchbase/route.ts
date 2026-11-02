import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { OAUTH_COOKIE, publicOrigin, readConnection, startAuthorization, writeConnection } from '@/lib/workspace/submissions/intelligence/crunchbase-oauth'
import { IntelligenceError } from '@/lib/workspace/submissions/intelligence/errors'

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const connection = readConnection(request, auth.user.id)
  return NextResponse.json({ connected: !!connection, connectedAt: connection?.connectedAt || null }, { headers: { 'Cache-Control': 'private, no-store' } })
}
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  try {
    const body = await request.json().catch(() => ({}))
    const origin = publicOrigin(request), start = startAuthorization(auth.user.id, origin, body.returnTo)
    const response = NextResponse.json({ url: start.url }, { headers: { 'Cache-Control': 'private, no-store' } })
    response.cookies.set(OAUTH_COOKIE, start.cookie, { httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'lax', path: '/api/user/integrations/crunchbase', maxAge: 600 })
    return response
  } catch (error) {
    return NextResponse.json({ error: error instanceof IntelligenceError ? error.message : 'Crunchbase sign-in could not be started.' }, { status: error instanceof IntelligenceError ? error.status : 503 })
  }
}
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const response = NextResponse.json({ connected: false })
  writeConnection(response, null)
  response.cookies.set(OAUTH_COOKIE, '', { path: '/api/user/integrations/crunchbase', maxAge: 0 })
  return response
}
