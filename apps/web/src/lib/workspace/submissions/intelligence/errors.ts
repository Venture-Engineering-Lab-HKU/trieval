export class IntelligenceError extends Error {
  constructor(message: string, readonly status = 503, readonly code = 'unavailable') { super(message) }
}

/** Provider bodies can contain HTML, credentials, or account details. Never expose them. */
export function providerFailure(status: number, provider: string): never {
  if (status === 401 || status === 403) throw new IntelligenceError(`${provider} needs to be reconnected or does not permit this request.`, 409, 'reconnect')
  if (status === 429) throw new IntelligenceError(`${provider} has reached its current usage limit. Your saved results are still available.`, 429, 'quota')
  throw new IntelligenceError(`${provider} could not complete the request. Your saved results are still available.`, 502, 'provider')
}
