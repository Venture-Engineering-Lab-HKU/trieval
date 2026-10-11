'use client'

import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

let cachedAccessToken: string | null = null
let cachedExpiresAtMs = 0
let sessionRevision = 0
let authNotificationRevision = 0
let sessionWasPrimed = false
const responseCache = new Map<string, { expiresAt: number; response: Promise<Response> }>()
const RESPONSE_CACHE_TTL_MS = 10_000
const RESPONSE_CACHE_MAX_ENTRIES = 80
const CACHEABLE_API_PREFIXES = [
  '/api/admin/analytics',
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
    sessionRevision += 1
    clearResponseCache()
  }
  cachedAccessToken = nextAccessToken
  cachedExpiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0
}

export function primeAuthSession(session: Session | null) {
  authNotificationRevision += 1
  sessionWasPrimed = true
  clearResponseCache()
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
  // A known logout is authoritative; never resurrect it from an older read.
  if (sessionWasPrimed && !cachedAccessToken) return null

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const revision = sessionRevision
    const notificationRevision = authNotificationRevision
    const { data, error } = await supabase.auth.getSession()
    if (revision !== sessionRevision || notificationRevision !== authNotificationRevision) {
      return hasUsableCachedToken() ? cachedAccessToken : null
    }
    if (error) throw new Error('Unable to resolve authentication session')
    setCachedSession(data.session)
    if (hasUsableCachedToken()) return cachedAccessToken
    if (sessionWasPrimed && !cachedAccessToken) return null

    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
  }

  return null
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const origin = typeof window !== 'undefined' ? window.location.origin : null
  const target = new URL(rawUrl, origin ?? 'https://local.invalid')
  const trusted = rawUrl.startsWith('/api/') && !rawUrl.startsWith('//') || !!origin && target.origin === origin && target.pathname.startsWith('/api/')
  if (!trusted) throw new Error('Authenticated requests must target a same-origin API route')
  const notificationRevision = authNotificationRevision
  const token = await waitForAccessToken()
  if (notificationRevision !== authNotificationRevision || (token && token !== cachedAccessToken)) {
    throw new Error('Authentication session changed during request')
  }
  const revision = sessionRevision
  const method = requestMethod(input, init)

  const headers = new Headers(init.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined))
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const mutation = method !== 'GET' && method !== 'HEAD'
  if (mutation) clearResponseCache()

  const performRequest = async () => {
    try {
      const response = await fetch(input, { ...init, headers })
      if (revision !== sessionRevision) throw new Error('Authentication session changed during request')
      return response
    } finally {
      // A read made while a write was pending must not survive its completion.
      if (mutation) clearResponseCache()
    }
  }

  const pathKey = cacheKeyFor(input, init)
  const cacheKey = pathKey ? `${revision}:${pathKey}` : null
  if (init.cache === 'no-store') {
    if (cacheKey) responseCache.delete(cacheKey)
    try { return await performRequest() } finally {
      if (cacheKey) responseCache.delete(cacheKey)
    }
  }
  if (!cacheKey || !token) return performRequest()

  const now = Date.now()
  const cached = responseCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    const response = await cached.response
    if (revision !== sessionRevision) throw new Error('Authentication session changed during request')
    return response.clone()
  }

  pruneResponseCache(now)
  const evictOwnEntry = () => {
    if (responseCache.get(cacheKey)?.response === responsePromise) responseCache.delete(cacheKey)
  }
  const responsePromise = performRequest().then((response) => {
    if (!response.ok) evictOwnEntry()
    return response
  }).catch((error) => {
    evictOwnEntry()
    throw error
  })

  responseCache.set(cacheKey, {
    expiresAt: now + RESPONSE_CACHE_TTL_MS,
    response: responsePromise,
  })

  return (await responsePromise).clone()
}
