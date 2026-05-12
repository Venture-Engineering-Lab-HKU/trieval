'use client'

import { supabase } from '@/lib/supabase'

async function waitForAccessToken(): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data } = await supabase.auth.getSession()
    if (data.session?.access_token) return data.session.access_token

    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
  }

  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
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
