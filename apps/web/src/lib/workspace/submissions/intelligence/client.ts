'use client'

import { authFetch } from '@/lib/api-client'

export class DiscoveryRequestError extends Error {
  constructor(message: string, readonly code = 'unavailable', readonly status = 503) { super(message) }
}
export async function discoveryRequest(path: string, init: RequestInit = {}) {
  let response: Response
  try { response = await authFetch(path, { ...init, cache: 'no-store' }) }
  catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new DiscoveryRequestError('The connection was interrupted. Check saved results before searching again.')
  }
  const isJson = (response.headers.get('content-type') || '').includes('application/json')
  const body = isJson ? await response.json().catch(() => null) : null
  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
    const fallback = response.status === 401 ? 'Your session expired. Sign in again.' : response.status === 403 ? 'You no longer have access to this submission.'
      : 'The service did not return a usable response. Check saved results, then try again.'
    throw new DiscoveryRequestError(typeof body?.error === 'string' && !/[<>]/.test(body.error) ? body.error : fallback,
      typeof body?.code === 'string' ? body.code : 'unavailable', response.status)
  }
  return body as Record<string, unknown>
}
