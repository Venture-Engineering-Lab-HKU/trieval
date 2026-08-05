export type ProductionReviewerEngine = 'gemini-strict' | 'legacy'

export function resolveProductionReviewerEngine(): ProductionReviewerEngine {
  return 'gemini-strict'
}

export function isGeminiProductionReviewerEnabled() {
  return resolveProductionReviewerEngine() !== 'legacy'
}
