export const OPPORTUNITY_SECTORS = [
  { value: 'ai', label: 'AI / machine learning' },
  { value: 'software', label: 'Other software' },
  { value: 'health', label: 'Health / wellbeing' },
  { value: 'education-work', label: 'Education / future of work' },
  { value: 'climate', label: 'Climate / environment' },
  { value: 'other', label: 'Other sectors' },
] as const
export const OPPORTUNITY_STAGES = [
  { value: 'idea', label: 'Idea only' },
  { value: 'prototype', label: 'Working prototype / MVP' },
  { value: 'early-customers', label: 'Early customers / revenue' },
] as const
export const OPPORTUNITY_ATTENDANCE = [
  { value: 'remote', label: 'Online only' },
  { value: 'us', label: 'United States' },
  { value: 'uk', label: 'United Kingdom' },
  { value: 'europe', label: 'Mainland Europe' },
  { value: 'anywhere', label: 'Any of these locations' },
] as const

export type OpportunityProfile = { sector: string; stage: string; attendance: string; impact: boolean }
export type OpportunityDeadline =
  | { kind: 'timestamp'; at: string; label: string }
  | { kind: 'date'; date: string; label: string }
export type StartupOpportunity = {
  id: string
  name: string
  kind: 'Competition' | 'Accelerator'
  sectors: readonly string[] | 'all'
  stages: readonly string[]
  attendance: 'us' | 'uk' | 'europe' | 'remote'
  requiresImpact: boolean
  summary: string
  requirements: string
  schedule: string
  deadline: OpportunityDeadline
  status: 'open' | 'closed' | 'unconfirmed'
  verifiedAt: string
  sourceUrl: string
  eligibilityUrl?: string
  terms?: string
}

// Organizer pages rechecked 26 October UTC / 27 October 2026 India time.
// No rolling/unknown deadlines, inferred next-year dates, scraping or AI calls.
// New cohorts require a source check and an explicit catalog update.
export const STARTUP_OPPORTUNITIES: readonly StartupOpportunity[] = [
  {
    id: 'yc-winter-2027', name: 'Y Combinator — Winter 2027', kind: 'Accelerator',
    sectors: 'all', stages: ['idea', 'prototype', 'early-customers'], attendance: 'us', requiresImpact: false,
    summary: 'Startup support, partner advice and an investor network across sectors.',
    requirements: 'Open to founders worldwide, including idea-stage teams. In-person San Francisco batch and full-time work on the company if accepted. Review investment and incorporation terms.',
    schedule: 'January–March 2027 · San Francisco',
    deadline: { kind: 'timestamp', at: '2026-11-03T04:00:00.000Z', label: '2 November 2026, 8 pm Pacific Time (on-time deadline)' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    sourceUrl: 'https://www.ycombinator.com/apply', eligibilityUrl: 'https://www.ycombinator.com/faq',
  },
  {
    id: 'mit-solve-climate-2027', name: 'MIT Solve — 2027 Global Climate Challenge', kind: 'Competition',
    sectors: ['climate'], stages: ['prototype', 'early-customers'], attendance: 'us', requiresImpact: true,
    summary: 'A challenge for technology addressing climate resilience and decarbonization.',
    requirements: 'At least a working prototype for this route. Selected Solver teams attend US events. If you were selected by Solve before, apply with a different solution.',
    schedule: 'Virtual finalist judging; US program events if selected',
    deadline: { kind: 'timestamp', at: '2026-11-06T17:00:00.000Z', label: '6 November 2026, noon EST' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    sourceUrl: 'https://solve.mit.edu/challenges/2027-global-climate-challenge',
  },
  {
    id: 'humantech-2026', name: 'HumanTech Startup Challenge 2026', kind: 'Competition',
    sectors: ['ai', 'health', 'education-work'], stages: ['prototype', 'early-customers'], attendance: 'europe', requiresImpact: true,
    summary: 'Pitch a technology that benefits people or their environment.',
    requirements: 'Bring a working MVP aligned with a listed theme. A founder must attend the Warsaw final on 3 December and present in English. No entry fee.',
    schedule: '3 December 2026 · Warsaw, Poland',
    deadline: { kind: 'timestamp', at: '2026-11-10T22:59:00.000Z', label: '10 November 2026, 23:59 CET' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    terms: 'Application is free. Confirm any travel and attendance costs with the organizer.',
    sourceUrl: 'https://humantechsummit.com/startup-challenge/',
  },
  {
    id: 'techstars-london-spring-2027', name: 'Techstars London — Spring 2027', kind: 'Accelerator',
    sectors: 'all', stages: ['prototype', 'early-customers'], attendance: 'uk', requiresImpact: false,
    summary: 'Mentorship and startup support for early-stage founders across sectors.',
    requirements: 'Welcomes founders worldwide. Check London attendance arrangements and the investment terms before applying.',
    schedule: '8 March–3 June 2027 · London',
    deadline: { kind: 'date', date: '2026-11-18', label: '18 November 2026 — closing time not published' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    sourceUrl: 'https://www.techstars.com/accelerators/london', eligibilityUrl: 'https://www.techstars.com/accelerator-hub',
  },
  {
    id: 'mit-solve-health-2027', name: 'MIT Solve — 2027 Global Health Challenge', kind: 'Competition',
    sectors: ['health'], stages: ['prototype', 'early-customers'], attendance: 'us', requiresImpact: true,
    summary: 'Technology improving equitable access to health and quality care.',
    requirements: 'A functioning prototype or later-stage solution for this route. Concept-stage work is only reviewed under the separate Indigenous Communities Fellowship. Check program-event participation and prior-Solver restrictions.',
    schedule: 'Virtual finalist judging; confirm US program-event requirements with Solve',
    deadline: { kind: 'timestamp', at: '2026-11-06T17:00:00.000Z', label: '6 November 2026, noon EST' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    sourceUrl: 'https://solve.mit.edu/challenges/2027-global-health-challenge',
  },
  {
    id: 'mit-solve-learning-2027', name: 'MIT Solve — 2027 Global Learning Challenge', kind: 'Competition',
    sectors: ['education-work'], stages: ['prototype', 'early-customers'], attendance: 'us', requiresImpact: true,
    summary: 'Technology addressing education gaps and improving learning outcomes.',
    requirements: 'A functioning prototype or later-stage solution for this route. Concept-stage work is only reviewed under the separate Indigenous Communities Fellowship. Check program-event participation and prior-Solver restrictions.',
    schedule: 'Virtual finalist judging; confirm US program-event requirements with Solve',
    deadline: { kind: 'timestamp', at: '2026-11-06T17:00:00.000Z', label: '6 November 2026, noon EST' },
    status: 'open', verifiedAt: '2026-10-26T18:43:53.000Z',
    sourceUrl: 'https://solve.mit.edu/challenges/2027-global-learning-challenge',
  },
]

export function emptyOpportunityProfile(): OpportunityProfile {
  return { sector: '', stage: '', attendance: '', impact: false }
}

export function hasOpportunityProfile(profile: OpportunityProfile) {
  return OPPORTUNITY_SECTORS.some(({ value }) => value === profile.sector)
    && OPPORTUNITY_STAGES.some(({ value }) => value === profile.stage)
    && OPPORTUNITY_ATTENDANCE.some(({ value }) => value === profile.attendance)
    && typeof profile.impact === 'boolean'
}

export function addTwoCalendarMonths(now: Date) {
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 3, 0)).getUTCDate()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, Math.min(now.getUTCDate(), lastDay),
    now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), now.getUTCMilliseconds()))
}

export function opportunityDeadlineBounds(deadline: OpportunityDeadline) {
  if (deadline.kind === 'timestamp') {
    // Explicit offset required: never parse a provider's unspecified local time
    // using the browser/server timezone.
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(deadline.at)) return null
    const at = Date.parse(deadline.at)
    return Number.isFinite(at) ? { earliest: at, latest: at } : null
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline.date)) return null
  const at = Date.parse(`${deadline.date}T00:00:00.000Z`)
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== deadline.date) return null
  // No closing time/zone was published. Only display while the entire possible
  // deadline day (UTC+14 through UTC-12) is safely inside the requested window.
  return { earliest: at - 14 * 3_600_000, latest: at + 36 * 3_600_000 - 1 }
}

function safeSourceLink(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch { return false }
}

export function suggestStartupOpportunities(profile: OpportunityProfile, now: Date, catalog = STARTUP_OPPORTUNITIES, limit = 3) {
  if (!hasOpportunityProfile(profile) || !Number.isFinite(now.getTime())) return []
  const upper = addTwoCalendarMonths(now).getTime()
  return catalog.flatMap((opportunity) => {
    const deadline = opportunityDeadlineBounds(opportunity.deadline)
    const checked = Date.parse(opportunity.verifiedAt)
    if (opportunity.status !== 'open' || !deadline || deadline.earliest <= now.getTime() || deadline.latest > upper
      || !Number.isFinite(checked) || checked > now.getTime() || !safeSourceLink(opportunity.sourceUrl)
      || (opportunity.eligibilityUrl && !safeSourceLink(opportunity.eligibilityUrl))
      || (opportunity.sectors !== 'all' && !opportunity.sectors.includes(profile.sector))
      || !opportunity.stages.includes(profile.stage) || (opportunity.requiresImpact && !profile.impact)
      || (opportunity.attendance !== 'remote' && profile.attendance !== 'anywhere' && profile.attendance !== opportunity.attendance)) return []
    return [{ ...opportunity, sortDeadline: deadline.earliest,
      reason: `${opportunity.sectors === 'all' ? 'Open across sectors' : 'Matches your sector'}; accepts your selected stage; fits where you can participate. Full eligibility still requires organizer confirmation.`,
    }]
  }).sort((left, right) => left.sortDeadline - right.sortDeadline || left.name.localeCompare(right.name)).slice(0, Math.max(0, limit))
}

export function nextOpportunityRefreshDelay(now: number, catalog = STARTUP_OPPORTUNITIES) {
  const future = catalog.flatMap(({ deadline }) => {
    const bounds = opportunityDeadlineBounds(deadline)
    return bounds && bounds.earliest > now ? [bounds.earliest - now] : []
  })
  return Math.max(1, Math.min(60_000, ...future))
}
