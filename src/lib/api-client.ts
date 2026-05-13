'use client'

import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

let cachedAccessToken: string | null = null
let cachedExpiresAtMs = 0

function setCachedSession(session: Session | null) {
  cachedAccessToken = session?.access_token ?? null
  cachedExpiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0
}

export function primeAuthSession(session: Session | null) {
  setCachedSession(session)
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

  const headers = new Headers(init.headers)
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  return fetch(input, {
    ...init,
    headers,
  })
}
