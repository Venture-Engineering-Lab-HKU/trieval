import { createHash } from 'node:crypto'
import { programSchema, safeWebUrl, type Program } from './contracts'
import { IntelligenceError } from './errors'
import { object } from './crunchbase-mcp'
import { searchWeb } from './web-search'

/** Organizer-owned sources. Search snippets are evidence, not verified eligibility or deadlines. */
export const PROGRAM_ORGANIZERS = [
  { host: 'ycombinator.com', name: 'Y Combinator', kind: 'Accelerator', url: 'https://www.ycombinator.com/apply' },
  { host: 'techstars.com', name: 'Techstars', kind: 'Accelerator', url: 'https://www.techstars.com/accelerators' },
  { host: '500.co', name: '500 Global', kind: 'Accelerator', url: 'https://500.co/' },
  { host: 'antler.co', name: 'Antler', kind: 'Accelerator', url: 'https://www.antler.co/' },
  { host: 'joinef.com', name: 'Entrepreneur First', kind: 'Accelerator', url: 'https://www.joinef.com/' },
  { host: 'masschallenge.org', name: 'MassChallenge', kind: 'Accelerator', url: 'https://masschallenge.org/' },
  { host: 'hultprize.org', name: 'Hult Prize', kind: 'Competition', url: 'https://www.hultprize.org/' },
  { host: 'startupworldcup.io', name: 'Startup World Cup', kind: 'Competition', url: 'https://www.startupworldcup.io/' },
  { host: 'hku.hk', name: 'The University of Hong Kong', kind: 'Startup program', url: 'https://tto.hku.hk/' },
  { host: 'hkstp.org', name: 'Hong Kong Science and Technology Parks', kind: 'Startup program', url: 'https://www.hkstp.org/' },
  { host: 'cyberport.hk', name: 'Cyberport', kind: 'Startup program', url: 'https://www.cyberport.hk/' },
  { host: 'startupindia.gov.in', name: 'Startup India', kind: 'Startup program', url: 'https://www.startupindia.gov.in/' },
] as const

export function publishedDeadline(content: string): { date: string; evidence: string } | null {
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const month = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)'
  const date = `(?:\\d{4}-\\d{2}-\\d{2}|${month}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+${month}\\.?[,]?\\s+\\d{4})`
  const match = content.match(new RegExp(`(?:application(?:s)? (?:deadline|close|closes|due)|apply by|deadline (?:for applications|to apply))[^.!?\\n]{0,60}?(${date})`, 'i'))
  if (!match) return null
  const raw = match[1].replace(/(\d)(?:st|nd|rd|th)/gi, '$1').replace(/[,.]/g, '')
  let iso = raw
  if (!/^\d{4}-/.test(raw)) {
    const parts = raw.split(/\s+/), monthPart = parts.find(part => /^[a-z]/i.test(part))
    const monthIndex = months.indexOf(monthPart?.slice(0, 3).toLowerCase() || '')
    const year = parts.find(part => /^\d{4}$/.test(part)), day = parts.find(part => /^\d{1,2}$/.test(part))
    if (monthIndex < 0 || !year || !day) return null
    iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${day.padStart(2, '0')}`
  }
  const parsed = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? { date: iso, evidence: match[0].slice(0, 700) } : null
}

export function programsFromSearch(value: unknown): Program[] {
  const payload = object(value)
  if (!Array.isArray(payload.results)) throw new IntelligenceError('Program sources returned an incomplete response. Try again.', 502)
  const programs: Program[] = [], seen = new Set<string>()
  for (const raw of payload.results) {
    const result = object(raw)
    if (typeof result.url !== 'string' || !safeWebUrl(result.url) || typeof result.title !== 'string' || typeof result.content !== 'string') continue
    const link = new URL(result.url)
    const organizer = PROGRAM_ORGANIZERS.find(item => link.hostname === item.host || link.hostname.endsWith(`.${item.host}`))
    if (!organizer || /\/(?:news|press|blog|newsroom|stories|alumni|content|companies|directory|portfolio|events|jobs|funding)(?:\/|$)/i.test(link.pathname)) continue
    // An organizer's company directory, homepage or news article is not an application opportunity.
    if (/^\/(?:[a-z]{2}\/?)?$/i.test(link.pathname)) continue
    if (!/appl(?:y|ication)|accelerat|incubat|competition|cohort|program|programme/i.test(`${result.title} ${link.pathname}`)) continue
    link.hash = ''; for (const key of [...link.searchParams.keys()]) if (/^utm_|^(fbclid|gclid)$/.test(key)) link.searchParams.delete(key)
    if (seen.has(link.href)) continue
    seen.add(link.href)
    const rolling = result.content.match(/[^.!?\n]{0,150}applications? (?:are )?(?:accepted|reviewed|open) (?:on a )?rolling basis[^.!?\n]{0,150}[.!?]?/i)?.[0]?.trim()
    const deadline = publishedDeadline(result.content)
    programs.push(programSchema.parse({ id: `program-${createHash('sha256').update(link.href).digest('hex').slice(0, 24)}`,
      name: result.title.trim().slice(0, 250) || organizer.name, organizer: organizer.name, kind: organizer.kind,
      sourceUrl: link.href, description: result.content.trim().slice(0, 1600),
      applicationStatus: deadline ? 'Published deadline' : rolling ? 'Rolling applications' : 'Check application dates',
      deadlineDate: deadline?.date || null, applicationEvidence: deadline?.evidence || rolling?.slice(0, 700) || '' }))
    if (programs.length === 16) break
  }
  return programs
}
export async function findPrograms(query: string, fetcher: typeof fetch = fetch) {
  if (!process.env.TAVILY_API_KEY) throw new IntelligenceError('Program search is not configured. You can still browse the organizer directory.', 503, 'configuration')
  const payload = await searchWeb(`Startup accelerator competition applications ${new Date().getUTCFullYear()} ${query.slice(0, 350)}`,
    { limit: 16, domains: PROGRAM_ORGANIZERS.map(item => item.host) }, fetcher)
  return { programs: programsFromSearch(payload), notices: ['Matches come from organizer websites. Confirm the current intake, deadline and eligibility on the application page.'] }
}
