import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { IntelligenceError } from './errors'
import { CrunchbaseOAuthError, oauthFailureCode } from './crunchbase-errors'

export const MCP_URL = 'https://mcp.crunchbase.com'
export const CALLBACK_PATH = '/api/user/integrations/crunchbase/callback'
export const CLIENT_PATH = '/api/integrations/crunchbase/client'
export const OAUTH_COOKIE = 'trieval_cb_oauth'
const CONNECTION_COOKIE = 'trieval_cb_connection'
const COOKIE_CHUNK = 3600
const MAX_CHUNKS = 4
const tokenSchema = z.object({
  userId: z.string().uuid(), accessToken: z.string().min(1), refreshToken: z.string().nullable(),
  expiresAt: z.number().finite().positive().nullable(), origin: z.string().url(), connectedAt: z.string().datetime(),
})
export type CrunchbaseConnection = z.infer<typeof tokenSchema>
const pendingSchema = z.object({ userId: z.string().uuid(), state: z.string(), verifier: z.string(), origin: z.string().url(), returnTo: z.string(), expiresAt: z.number() })

function encryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new IntelligenceError('Crunchbase connection storage is not configured.', 503, 'configuration')
  return createHash('sha256').update(`trieval:crunchbase:cookie:v1:${secret}`).digest()
}
export function seal(value: unknown, purpose: string) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(purpose))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
}
export function unseal(value: string, purpose: string): unknown {
  try {
    const bytes = Buffer.from(value, 'base64url')
    if (bytes.length < 29 || bytes.length > MAX_CHUNKS * COOKIE_CHUNK) throw new Error()
    const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12))
    cipher.setAAD(Buffer.from(purpose)); cipher.setAuthTag(bytes.subarray(12, 28))
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'))
  } catch { throw new IntelligenceError('The Crunchbase connection expired. Connect your account again.', 409, 'reconnect') }
}
export function publicOrigin(request: NextRequest) {
  const origin = request.nextUrl.origin
  const url = new URL(origin)
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new IntelligenceError('Crunchbase sign-in requires HTTPS.', 400)
  return origin
}
export function safeReturnTo(value: unknown) {
  return typeof value === 'string' && /^\/user\/[a-zA-Z0-9/_?=&%.-]*$/.test(value) && !value.includes('\\') ? value.slice(0, 1500) : '/user/submissions'
}
export function clientMetadata(origin: string) {
  return { client_id: `${origin}${CLIENT_PATH}`, client_name: 'TriEval', client_uri: origin,
    redirect_uris: [`${origin}${CALLBACK_PATH}`], grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'offline_access' }
}
export function startAuthorization(userId: string, origin: string, returnTo: unknown) {
  const state = randomBytes(32).toString('base64url'), verifier = randomBytes(48).toString('base64url')
  const pending = { userId, state, verifier, origin, returnTo: safeReturnTo(returnTo), expiresAt: Date.now() + 10 * 60_000 }
  const authorize = new URL('https://www.crunchbase.com/oauth/authorize')
  authorize.search = new URLSearchParams({ client_id: `${origin}${CLIENT_PATH}`, redirect_uri: `${origin}${CALLBACK_PATH}`,
    response_type: 'code', scope: 'offline_access', state, resource: MCP_URL,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }).toString()
  return { url: authorize.href, cookie: seal(pending, 'oauth'), pending }
}
export function readPending(cookie: string | undefined, state: string | null, origin: string) {
  if (!cookie || !state) throw new CrunchbaseOAuthError('state_missing', 400)
  let pending: z.infer<typeof pendingSchema>
  try { pending = pendingSchema.parse(unseal(cookie, 'oauth')) }
  catch { throw new CrunchbaseOAuthError('state_invalid', 400) }
  const expected = Buffer.from(pending.state), received = Buffer.from(state)
  if (pending.expiresAt <= Date.now()) throw new CrunchbaseOAuthError('state_expired', 400)
  if (received.length !== expected.length || !timingSafeEqual(expected, received) || pending.origin !== origin) throw new CrunchbaseOAuthError('state_invalid', 400)
  return pending
}
export function readConnection(request: NextRequest, userId: string): CrunchbaseConnection | null {
  const count = Number(request.cookies.get(CONNECTION_COOKIE)?.value)
  if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS) return null
  const raw = Array.from({ length: count }, (_, i) => request.cookies.get(`${CONNECTION_COOKIE}_${i}`)?.value || '').join('')
  try {
    const connection = tokenSchema.parse(unseal(raw, 'connection'))
    return connection.userId === userId && connection.origin === publicOrigin(request) ? connection : null
  } catch { return null }
}
export function writeConnection(response: NextResponse, connection: CrunchbaseConnection | null) {
  const raw = connection ? seal(connection, 'connection') : ''
  if (raw.length > COOKIE_CHUNK * MAX_CHUNKS) throw new IntelligenceError('Crunchbase returned credentials larger than this connection supports.', 502)
  const count = Math.ceil(raw.length / COOKIE_CHUNK)
  const options = { httpOnly: true, secure: connection ? connection.origin.startsWith('https:') : process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/api/user', maxAge: 30 * 24 * 60 * 60 }
  response.cookies.set(CONNECTION_COOKIE, String(count), { ...options, maxAge: count ? options.maxAge : 0 })
  for (let i = 0; i < MAX_CHUNKS; i++) response.cookies.set(`${CONNECTION_COOKIE}_${i}`, raw.slice(i * COOKIE_CHUNK, (i + 1) * COOKIE_CHUNK), { ...options, maxAge: i < count ? options.maxAge : 0 })
}
export async function tokenRequest(params: Record<string, string>, fetcher: typeof fetch = fetch) {
  let response: Response
  try { response = await fetcher('https://oauth.crunchbase.com/token', { method: 'POST', redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(params), signal: AbortSignal.timeout(15_000) }) }
  catch { throw new CrunchbaseOAuthError('token_unavailable', 502) }
  const body = await response.json().catch(() => null)
  if (!response.ok || body?.error) throw new CrunchbaseOAuthError(oauthFailureCode(body?.error))
  // OAuth expires_in is optional. Unknown lifetime is distinct from expired;
  // refresh on use if a refresh token exists, otherwise use the grant until rejected.
  const parsed = z.object({ access_token: z.string().min(1), token_type: z.string(), refresh_token: z.string().optional(), expires_in: z.number().positive().optional() })
    .safeParse(body)
  if (!parsed.success || parsed.data.token_type.toLowerCase() !== 'bearer') throw new CrunchbaseOAuthError('token_invalid', 502)
  return parsed.data
}
export async function usableConnection(connection: CrunchbaseConnection, fetcher: typeof fetch = fetch) {
  if (connection.expiresAt === null && !connection.refreshToken || connection.expiresAt !== null && connection.expiresAt > Date.now() + 60_000) return connection
  if (!connection.refreshToken) throw new IntelligenceError('Connect your Crunchbase account again to continue.', 409, 'reconnect')
  const tokens = await tokenRequest({ grant_type: 'refresh_token', refresh_token: connection.refreshToken,
    client_id: `${connection.origin}${CLIENT_PATH}`, resource: MCP_URL }, fetcher)
  return { ...connection, accessToken: tokens.access_token, refreshToken: tokens.refresh_token || connection.refreshToken, expiresAt: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : null }
}
