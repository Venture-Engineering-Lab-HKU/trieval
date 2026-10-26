import { opportunityDeadlineBounds, suggestStartupOpportunities, type OpportunityProfile, type StartupOpportunity } from '../startup-opportunities'
import type { OpportunitySnapshot, SavedOpportunity } from './contracts'

export const OPPORTUNITY_SOURCE_MAX_AGE_MS = 14 * 86400000
export function opportunityNeedsRecheck(verifiedAt: string, now: number) {
  const checked = Date.parse(verifiedAt)
  return !Number.isFinite(checked) || checked > now || now - checked > OPPORTUNITY_SOURCE_MAX_AGE_MS
}
export function currentOpportunitySuggestions(profile: OpportunityProfile, now: Date, catalog?: readonly StartupOpportunity[]) {
  return suggestStartupOpportunities(profile, now, catalog, 100).filter(item => !opportunityNeedsRecheck(item.verifiedAt, now.getTime()))
}
export function snapshotOpportunity(opportunity: StartupOpportunity & { reason: string }): OpportunitySnapshot {
  const bounds = opportunityDeadlineBounds(opportunity.deadline)
  if (!bounds) throw new Error('This opportunity has no confirmed application deadline.')
  return { id: opportunity.id, name: opportunity.name, kind: opportunity.kind, sourceUrl: opportunity.sourceUrl,
    eligibilityUrl: opportunity.eligibilityUrl || '', requirements: opportunity.requirements, schedule: opportunity.schedule,
    deadlineLabel: opportunity.deadline.label, deadlineEarliest: new Date(bounds.earliest).toISOString(), deadlineLatest: new Date(bounds.latest).toISOString(),
    verifiedAt: opportunity.verifiedAt, reason: opportunity.reason,
    terms: opportunity.terms || 'Funding, equity, fees and travel terms require confirmation on the organizer’s official pages.' }
}
export function savedOpportunityState(saved: SavedOpportunity, now: number) {
  const closes = Date.parse(saved.opportunity.deadlineEarliest)
  if (closes <= now) return 'Deadline passed or closing time uncertain'
  return opportunityNeedsRecheck(saved.opportunity.verifiedAt, now) ? 'Source needs rechecking' : 'Check full eligibility with the organizer'
}
