/** Fixed messages only. Never render an OAuth provider's raw error_description. */
export const CRUNCHBASE_FAILURE_MESSAGES = {
  failed: 'Crunchbase sign-in did not complete. Please connect again.',
  cancelled: 'Crunchbase sign-in was cancelled. You can connect again.',
  state_missing: 'The sign-in session was not available when you returned. Start Connect Crunchbase again from this tab.',
  state_invalid: 'The sign-in session could not be verified. Start Connect Crunchbase again from this tab.',
  state_expired: 'The sign-in session expired. Start Connect Crunchbase again.',
  invalid_client: 'Crunchbase did not recognize the TriEval connection. The connection setup needs to be corrected before signing in again.',
  invalid_grant: 'Crunchbase did not accept the sign-in code. Start a fresh connection and complete it once.',
  invalid_scope: 'Crunchbase did not accept the requested access. The connection setup needs to be corrected.',
  invalid_redirect: 'Crunchbase did not accept the return address. The connection setup needs to be corrected.',
  token_unavailable: 'Crunchbase could not complete the sign-in exchange. Please try connecting again.',
  token_invalid: 'Crunchbase returned incomplete sign-in credentials. The connection could not be saved.',
  account_unavailable: 'TriEval could not verify your active account after sign-in. Sign in to TriEval again and retry the connection.',
  connection_unavailable: 'TriEval could not save the Crunchbase connection. Please try again.',
} as const
export type CrunchbaseFailureCode = keyof typeof CRUNCHBASE_FAILURE_MESSAGES
export function crunchbaseFailureMessage(value: string | null) {
  return value && Object.hasOwn(CRUNCHBASE_FAILURE_MESSAGES, value) ? CRUNCHBASE_FAILURE_MESSAGES[value as CrunchbaseFailureCode] : null
}
