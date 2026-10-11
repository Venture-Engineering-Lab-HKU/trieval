import type { EvaluationProfileOption } from './contracts'

export const SYSTEM_PROFILE_ID = 'venture-pitch-review'

export const SYSTEM_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'Venture Pitch Review',
  description: 'Default review setup for startup pitch decks.',
  purpose: 'Evaluate investor readiness, evidence, narrative, execution risk, and deck quality.',
  is_default: true,
}
