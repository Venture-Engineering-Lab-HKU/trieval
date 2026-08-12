'use client'

import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

let cachedAccessToken: string | null = null
let cachedExpiresAtMs = 0
const responseCache = new Map<string, { expiresAt: number; response: Promise<Response> }>()
const RESPONSE_CACHE_TTL_MS = 10_000
const RESPONSE_CACHE_MAX_ENTRIES = 80
const CACHEABLE_API_PREFIXES = [
  '/api/admin/analytics',
  '/api/admin/providers',
  '/api/admin/provider-usage',
  '/api/admin/provider-jobs',
  '/api/admin/provider-limits',
  '/api/admin/experiments',
  '/api/cohorts',
  '/api/decks',
  '/api/human-assignment-requests',
  '/api/user/evaluation-profiles',
  '/api/user/review-assignments',
  '/api/user/reviewers',
  '/api/user/submissions',
  '/api/user/team-contexts',
] as const

function clearResponseCache() {
  responseCache.clear()
}

function setCachedSession(session: Session | null) {
  const nextAccessToken = session?.access_token ?? null
  if (nextAccessToken !== cachedAccessToken) {
    clearResponseCache()
  }
  cachedAccessToken = nextAccessToken
  cachedExpiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0
}

export function primeAuthSession(session: Session | null) {
  setCachedSession(session)
}

function requestMethod(input: RequestInfo | URL, init: RequestInit) {
  if (init.method) return init.method.toUpperCase()
  if (typeof Request !== 'undefined' && input instanceof Request) return input.method.toUpperCase()
  return 'GET'
}

function cacheKeyFor(input: RequestInfo | URL, init: RequestInit): string | null {
  if (
    requestMethod(input, init) !== 'GET' ||
    init.cache === 'no-store' ||
    init.headers ||
    init.signal
  ) return null

  if (typeof input === 'string') {
    const pathname = input.split('?', 1)[0]
    return CACHEABLE_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
      ? input
      : null
  }
  if (input instanceof URL) {
    const isSameOrigin = typeof window !== 'undefined' && input.origin === window.location.origin
    return isSameOrigin && CACHEABLE_API_PREFIXES.some(
      (prefix) => input.pathname === prefix || input.pathname.startsWith(`${prefix}/`)
    )
      ? `${input.pathname}${input.search}`
      : null
  }
  return null
}

function pruneResponseCache(now: number) {
  for (const [key, value] of responseCache) {
    if (value.expiresAt <= now) responseCache.delete(key)
  }
  while (responseCache.size >= RESPONSE_CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value
    if (typeof oldestKey !== 'string') break
    responseCache.delete(oldestKey)
  }
}

function hasUsableCachedToken() {
  // Leave a small buffer so requests do not start with a token that expires mid-flight.
  return Boolean(cachedAccessToken && cachedExpiresAtMs > Date.now() + 30_000)
}

async function waitForAccessToken(): Promise<string | null> {
  if (hasUsableCachedToken()) return cachedAccessToken

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data } = await supabase.auth.getSession()
    setCachedSession(data.session)
    if (hasUsableCachedToken()) return cachedAccessToken

    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
  }

  const { data } = await supabase.auth.getSession()
  setCachedSession(data.session)
  return cachedAccessToken
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = await waitForAccessToken()
  const method = requestMethod(input, init)

  const headers = new Headers(init.headers)
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  if (method !== 'GET') {
    clearResponseCache()
  }

  const cacheKey = cacheKeyFor(input, init)
  if (!cacheKey) {
    return fetch(input, {
      ...init,
      headers,
    })
  }

  const now = Date.now()
  const cached = responseCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return (await cached.response).clone()
  }

  pruneResponseCache(now)
  const responsePromise = fetch(input, {
    ...init,
    headers,
  }).then((response) => {
    if (!response.ok) responseCache.delete(cacheKey)
    return response
  }).catch((error) => {
    responseCache.delete(cacheKey)
    throw error
  })

  responseCache.set(cacheKey, {
    expiresAt: now + RESPONSE_CACHE_TTL_MS,
    response: responsePromise,
  })

  return (await responsePromise).clone()
}
