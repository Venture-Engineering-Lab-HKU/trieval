import { IntelligenceError } from './errors'
import { CRUNCHBASE_FAILURE_MESSAGES, type CrunchbaseFailureCode } from './crunchbase-status'

export class CrunchbaseOAuthError extends IntelligenceError {
  constructor(readonly reason: CrunchbaseFailureCode, status = 409) { super(CRUNCHBASE_FAILURE_MESSAGES[reason], status, 'reconnect') }
}
export function oauthFailureCode(value: unknown): CrunchbaseFailureCode {
  if (value === 'access_denied') return 'cancelled'
  if (value === 'invalid_client' || value === 'unauthorized_client') return 'invalid_client'
  if (value === 'invalid_grant') return 'invalid_grant'
  if (value === 'invalid_scope') return 'invalid_scope'
  if (value === 'redirect_uri_mismatch' || value === 'invalid_redirect_uri') return 'invalid_redirect'
  return 'token_unavailable'
}
