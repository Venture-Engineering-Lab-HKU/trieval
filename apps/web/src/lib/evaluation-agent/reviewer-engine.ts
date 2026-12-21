// Every evaluation scores on the Jev question panel (scoring-config.ts).
export type ProductionReviewerEngine = 'jev-questions'

export function resolveProductionReviewerEngine(): ProductionReviewerEngine {
  return 'jev-questions'
}
