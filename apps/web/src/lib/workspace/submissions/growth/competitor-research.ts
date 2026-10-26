import { z } from 'zod'
import { publicSourceUrl, type StartupContext, type GrowthCompetitor, type CompetitorResearchResult } from './contracts'

export type ResearchDocument = { id: string; title: string; url: string; content: string }
const claimSchema = z.object({ text: z.string().min(1).max(1000), sourceId: z.string(), quote: z.string().min(24).max(450) }).strict()
export const discoveryOutputSchema = z.object({ companies: z.array(z.object({
  name: z.string().min(1).max(120), website: z.string().max(2000), kind: z.enum(['Direct', 'Indirect', 'Workaround']),
  summary: claimSchema, pricing: claimSchema.nullable(), reason: z.string().min(1).max(1000),
  proposedDifference: z.string().min(1).max(1000), nextTest: z.string().max(1000),
  supportingSourceIds: z.array(z.string()).max(3),
}).strict()).max(10) }).strict()

const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase()
export const companyDomain = (value: string) => new URL(value).hostname.toLowerCase().replace(/^www\./, '')
function candidateId(domain: string) {
  let hash = 2166136261
  for (const character of domain) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  return `research:${domain.slice(0, 130)}:${(hash >>> 0).toString(16)}`
}
export function competitorQueries(context: StartupContext): string[] {
  const product = context.description.replace(/\s+/g, ' ').slice(0, 300)
  const audience = `${context.customer} ${context.market}`.trim().slice(0, 200)
  return [
    `${product} ${audience} competing products companies ${context.geography}`,
    `${audience} ${product} alternatives vendors official website`,
    `${context.name} ${audience} ${product} indirect alternatives existing solutions`,
  ].map(value => value.replace(/\s+/g, ' ').trim().slice(0, 700))
}

/** Citations can refer only to retrieved documents; quoted evidence must actually occur there.
 * This establishes traceability, not a guarantee that model paraphrases are correct. */
export function groundedCompetitorResult(input: {
  output: unknown; documents: ResearchDocument[]; context: StartupContext; requestId: string; checkedAt: string; queries: string[]; warnings: string[]
}): CompetitorResearchResult {
  const parsed = discoveryOutputSchema.parse(input.output)
  const documents = new Map(input.documents.map(item => [item.id, item]))
  const usedNames = new Set<string>(), usedDomains = new Set<string>()
  const warnings = [...input.warnings]
  const candidates: GrowthCompetitor[] = []
  for (const item of parsed.companies) {
    if (!publicSourceUrl(item.website)) continue
    const domain = companyDomain(item.website)
    const name = normalize(item.name)
    if (name === normalize(input.context.name) || usedNames.has(name) || usedDomains.has(domain)) continue
    const source = documents.get(item.summary.sourceId)
    if (!source || companyDomain(source.url) !== domain || !normalize(source.content).includes(normalize(item.summary.quote))) {
      warnings.push(`Excluded ${item.name}: no matching company-site evidence.`); continue
    }
    const sources = [{ url: source.url, title: source.title, quote: item.summary.quote, checkedAt: input.checkedAt }]
    let pricing = 'Unknown — not supported by the retrieved sources.'
    if (item.pricing) {
      const pricingSource = documents.get(item.pricing.sourceId)
      if (pricingSource && companyDomain(pricingSource.url) === domain && normalize(pricingSource.content).includes(normalize(item.pricing.quote))) {
        // Keep the actual sourced terms; a matching quote must not license an
        // invented price in a model's paraphrase.
        pricing = item.pricing.quote
        sources.push({ url: pricingSource.url, title: pricingSource.title, quote: item.pricing.quote, checkedAt: input.checkedAt })
      }
    }
    for (const id of item.supportingSourceIds) {
      const extra = documents.get(id)
      if (extra && !sources.some(s => s.url === extra.url) && sources.length < 4) sources.push({ url: extra.url, title: extra.title, quote: '', checkedAt: input.checkedAt })
    }
    candidates.push({ id: candidateId(domain), companyName: item.name, sourceUrl: item.website,
      companySummary: item.summary.text, similarity: item.reason, difference: item.proposedDifference, nextTest: item.nextTest,
      kind: item.kind, pricing, origin: 'research', researchId: input.requestId, updatedAt: input.checkedAt, sources })
    usedNames.add(name); usedDomains.add(domain)
    if (candidates.length === 5) break
  }
  if (!candidates.length && parsed.companies.length) warnings.push('No candidate passed the source checks. Refine the business description and try again later.')
  return { candidates, checkedAt: input.checkedAt, queries: input.queries, warnings: [...new Set(warnings)].slice(0, 8), opportunities: [] }
}
