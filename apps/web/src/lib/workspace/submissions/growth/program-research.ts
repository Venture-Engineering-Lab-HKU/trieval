import { z } from 'zod'
import { addTwoCalendarMonths, opportunityDeadlineBounds } from '../startup-opportunities'
import { publicSourceUrl, type CompetitorResearchResult } from './contracts'
import { companyDomain, type ResearchDocument } from './competitor-research'

export const programOutputSchema = z.array(z.object({
  name: z.string().min(1).max(250), kind: z.enum(['Competition', 'Accelerator']),
  website: z.string().max(2000), sourceId: z.string(), quote: z.string().min(24).max(450),
  deadlineDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), deadlineQuote: z.string().min(10).max(450),
  requirements: z.string().min(1).max(2000), reason: z.string().min(1).max(1000),
})).max(8)
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase()

/** Accept only explicit calendar dates including a year in the retrieved text.
 * Unknown years, rolling deadlines and inferred closing times are excluded. */
export function quotedDeadlineMatches(date: string, quote: string) {
  const at = new Date(`${date}T00:00:00Z`)
  if (!Number.isFinite(at.getTime()) || at.toISOString().slice(0, 10) !== date) return false
  const year = at.getUTCFullYear(), day = at.getUTCDate()
  const month = at.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
  const monthPattern = `${month.slice(0, 3)}(?:${month.slice(3)})?\\.?`
  return new RegExp(`\\b${date}\\b|\\b${monthPattern}\\s+${day}(?:st|nd|rd|th)?(?:,|\\s)\\s*${year}\\b|\\b${day}(?:st|nd|rd|th)?\\s+${monthPattern}\\s+${year}\\b`, 'i').test(quote)
}

export function groundedPrograms(output: unknown, documents: ResearchDocument[], checkedAt: string): CompetitorResearchResult['opportunities'] {
  const parsed = z.array(z.unknown()).max(8).parse(output ?? []).flatMap(value => {
    const item = programOutputSchema.element.safeParse(value)
    return item.success ? [item.data] : []
  })
  const now = new Date(checkedAt), upper = addTwoCalendarMonths(now).getTime()
  const matches: CompetitorResearchResult['opportunities'] = []
  const seen = new Set<string>()
  for (const item of parsed) {
    if (!publicSourceUrl(item.website)) continue
    const source = documents.find(row => row.id === item.sourceId)
    if (!source || companyDomain(source.url) !== companyDomain(item.website)
      || !normalize(source.content).includes(normalize(item.quote))
      || !normalize(source.content).includes(normalize(item.deadlineQuote))
      || !/\b(?:deadline|closes?|closing|due|(?:apply|applications?|submissions?)\s+(?:by|until))\b/i.test(item.deadlineQuote)
      || !quotedDeadlineMatches(item.deadlineDate, item.deadlineQuote)) continue
    const bounds = opportunityDeadlineBounds({ kind: 'date', date: item.deadlineDate, label: item.deadlineQuote })
    if (!bounds || bounds.earliest <= now.getTime() || bounds.latest > upper) continue
    // Organizer application URLs distinguish programs on the same host.
    const url = new URL(item.website); url.hash = ''; url.search = ''
    const id = `web:${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`
    if (id.length > 120 || seen.has(id) || seen.has(normalize(item.name))) continue
    seen.add(id); seen.add(normalize(item.name))
    matches.push({ opportunity: { id, name: item.name, kind: item.kind, sourceUrl: source.url, eligibilityUrl: item.website,
      requirements: item.requirements, schedule: 'Check participation and location with the organizer.',
      deadlineLabel: `${item.deadlineDate} · confirm closing time with organizer`,
      deadlineEarliest: new Date(bounds.earliest).toISOString(), deadlineLatest: new Date(bounds.latest).toISOString(),
      verifiedAt: checkedAt, reason: item.reason, terms: 'Confirm funding, equity, fees, travel and full eligibility on the organizer’s website.' },
      quote: item.quote, deadlineQuote: item.deadlineQuote })
    if (matches.length === 6) break
  }
  return matches.sort((a, b) => Date.parse(a.opportunity.deadlineEarliest) - Date.parse(b.opportunity.deadlineEarliest))
}
