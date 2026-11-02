import { z } from 'zod'
import { GrowthError } from './server'

/** Provider errors can contain source text, credentials and full response bodies.
 * Keep only a fixed classification and numeric status in discovery diagnostics. */
export function researchFailure(error: unknown, stage: 'material' | 'discovery', requestId: string) {
  const details = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  const status = typeof details.status === 'number' && Number.isInteger(details.status)
    && details.status >= 400 && details.status <= 599 ? details.status : null
  let kind = 'unexpected'
  let failure = new GrowthError('Discovery could not finish. Your saved results are still available. Retry discovery after the cooldown.')

  if (error instanceof GrowthError) {
    kind = 'handled'
    failure = error
  } else if (error instanceof z.ZodError) {
    kind = 'invalid_output'
    failure = new GrowthError('Discovery returned incomplete information. Earlier results are saved; try refreshing later.')
  } else if (details.code === 'MODULE_NOT_FOUND' || details.code === 'ERR_MODULE_NOT_FOUND') {
    kind = 'missing_runtime'
    failure = new GrowthError('Discovery is missing a required server component. Please contact your workspace administrator.')
  } else if (status === 401 || status === 403 || status === 404) {
    kind = 'provider_configuration'
    failure = new GrowthError('The discovery service configuration was rejected. Please contact your workspace administrator.')
  } else if (status === 429) {
    kind = 'provider_limit'
    failure = new GrowthError('The discovery service limit has been reached. Saved results are still available. Try again after the cooldown.', 429)
  } else if (status === 413) {
    kind = 'request_too_large'
    failure = new GrowthError('The discovery service could not accept this amount of source material. Saved results are still available. Please contact your workspace administrator.')
  } else if (['APIConnectionTimeoutError', 'TimeoutError', 'AbortError'].includes(String(details.name))) {
    kind = 'timeout'
    failure = new GrowthError('The discovery service timed out. Saved results are still available. Retry discovery after the cooldown.')
  } else if (status === 400 || status === 422) {
    kind = 'provider_rejected'
    failure = new GrowthError('The discovery service rejected its research request. Saved results are still available. Please contact your workspace administrator if retrying does not help.')
  } else if ((status !== null && status >= 500) || details.name === 'APIConnectionError') {
    kind = 'provider_unavailable'
    failure = new GrowthError('The discovery service is temporarily unavailable. Saved results are still available. Retry discovery after the cooldown.')
  }

  console.error('[growth-discovery]', { requestId, stage, kind, status })
  return failure
}
