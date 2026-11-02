import { z } from 'zod'
import { companySchema, discoveryStateSchema, programSchema } from '../intelligence/contracts'
import { OPPORTUNITY_SECTORS, OPPORTUNITY_STAGES, OPPORTUNITY_ATTENDANCE } from '../startup-opportunities'

const text = (max: number) => z.string().trim().max(max)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}, 'Enter a valid date.')
export function publicSourceUrl(value: string) {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port
      && host.includes('.') && !/^[\d.]+$/.test(host) && !host.includes(':')
      && !/(?:^|\.)(?:localhost|local|internal|invalid|test)$/.test(host)
  } catch { return false }
}
export const sourceUrlSchema = text(2000).refine(publicSourceUrl, 'Use a public http or https source link without login details.')
export const startupContextSchema = z.object({
  name: text(120), description: text(1800), customer: text(350), market: text(350), geography: text(150),
}).strict()
export type StartupContext = z.infer<typeof startupContextSchema>
export const emptyStartupContext = (): StartupContext => ({ name: '', description: '', customer: '', market: '', geography: '' })
export const sourceSchema = z.object({
  url: sourceUrlSchema, title: text(250), quote: text(450), checkedAt: z.string().datetime(),
}).strict()
export const actionSchema = z.object({
  id: text(180).min(1), title: text(1000).min(1), reason: text(2000), nextStep: text(1600),
  completion: text(1000), category: text(200), criterionId: text(150),
  origin: z.enum(['evaluation', 'competitor', 'opportunity', 'manual']), sourceId: text(180),
  reportIds: z.array(text(180)).max(20), references: z.array(text(2000)).max(12),
  priority: z.enum(['High', 'Medium', 'Low']), status: z.enum(['todo', 'in_progress', 'done', 'dismissed']),
  owner: text(120), dueDate: z.union([z.literal(''), date]), notes: text(2500),
}).strict()
export type GrowthAction = z.infer<typeof actionSchema>
export const competitorSchema = z.object({
  id: text(180).min(1), companyName: text(120).min(1), sourceUrl: sourceUrlSchema,
  companySummary: text(1000).min(1), similarity: text(1000).min(1), difference: text(1000).min(1), nextTest: text(1000),
  kind: z.enum(['Direct', 'Indirect', 'Workaround']), pricing: text(500),
  origin: z.enum(['manual', 'research']), researchId: text(180), updatedAt: z.string().datetime(),
  sources: z.array(sourceSchema).max(4),
}).strict()
export type GrowthCompetitor = z.infer<typeof competitorSchema>
export const opportunityProfileSchema = z.object({
  sector: text(50).refine(v => !v || OPPORTUNITY_SECTORS.some(item => item.value === v)),
  stage: text(50).refine(v => !v || OPPORTUNITY_STAGES.some(item => item.value === v)),
  attendance: text(50).refine(v => !v || OPPORTUNITY_ATTENDANCE.some(item => item.value === v)), impact: z.boolean(),
}).strict()
export const opportunitySnapshotSchema = z.object({
  id: text(120).min(1), name: text(250).min(1), kind: z.enum(['Competition', 'Accelerator']),
  sourceUrl: sourceUrlSchema, eligibilityUrl: z.union([z.literal(''), sourceUrlSchema]),
  requirements: text(2000), schedule: text(500), deadlineLabel: text(250),
  deadlineEarliest: z.string().datetime(), deadlineLatest: z.string().datetime(),
  verifiedAt: z.string().datetime(), reason: text(1000), terms: text(1000),
}).strict()
export type OpportunitySnapshot = z.infer<typeof opportunitySnapshotSchema>
export const shortlistSchema = z.object({
  opportunity: opportunitySnapshotSchema,
  status: z.enum(['saved', 'preparing', 'applied', 'accepted', 'declined', 'withdrawn']), notes: text(2500),
}).strict()
export type SavedOpportunity = z.infer<typeof shortlistSchema>
const uniqueIds = <T extends { id: string }>(items: T[]) => new Set(items.map(item => item.id)).size === items.length
export const sectionSchemas = {
  actions: z.object({ items: z.array(actionSchema).max(100).refine(uniqueIds) }).strict(),
  competitors: z.object({
    context: startupContextSchema, entries: z.array(competitorSchema).max(5).refine(uniqueIds), dismissed: z.array(text(180)).max(100),
    discovery: discoveryStateSchema.optional(), savedCompanies: z.array(companySchema).max(30).refine(uniqueIds).optional(),
  }).strict(),
  opportunities: z.object({
    profile: opportunityProfileSchema, shortlist: z.array(shortlistSchema).max(30)
      .refine(items => new Set(items.map(item => item.opportunity.id)).size === items.length),
    discovery: discoveryStateSchema.optional(), savedPrograms: z.array(z.object({ program: programSchema,
      status: z.enum(['saved', 'preparing', 'applied']), notes: text(2500) })).max(30)
      .refine(items => new Set(items.map(item => item.program.id)).size === items.length).optional(),
  }).strict(),
}
export type GrowthSection = keyof typeof sectionSchemas
export type SectionData<K extends GrowthSection> = z.infer<(typeof sectionSchemas)[K]>
export type SectionResource<K extends GrowthSection> = {
  data: SectionData<K>; revision: number; updatedAt: string | null
}
export function emptySection<K extends GrowthSection>(section: K): SectionData<K> {
  return ({ actions: { items: [] }, competitors: { context: emptyStartupContext(), entries: [], dismissed: [] },
    opportunities: { profile: { sector: '', stage: '', attendance: '', impact: false }, shortlist: [] } }[section]) as SectionData<K>
}
export function parseSection<K extends GrowthSection>(section: K, value: unknown): SectionData<K> {
  return sectionSchemas[section].parse(value) as SectionData<K>
}
export const researchResultSchema = z.object({
  candidates: z.array(competitorSchema).max(5).refine(uniqueIds), queries: z.array(text(700)).max(3),
  checkedAt: z.string().datetime(), warnings: z.array(text(500)).max(8),
  brief: startupContextSchema.optional(),
  opportunities: z.array(z.object({ opportunity: opportunitySnapshotSchema, quote: text(450), deadlineQuote: text(450) }).strict()).max(6).default([]),
}).strict()
export type CompetitorResearchResult = z.infer<typeof researchResultSchema>
export const searchRecordSchema = z.object({
  request_id: z.string().uuid(), deck_id: z.string().uuid(), actor_id: z.string().uuid().nullable(),
  context: startupContextSchema, status: z.enum(['running', 'completed', 'failed']),
  result: researchResultSchema.nullable(), error: z.string().nullable(),
  started_at: z.string().datetime({ offset: true }), finished_at: z.string().datetime({ offset: true }).nullable(),
}).refine(row => row.status === 'completed' ? !!row.result && !!row.finished_at : row.result === null)
export type CompetitorSearchRecord = z.infer<typeof searchRecordSchema>
export function sameStartupContext(left: StartupContext, right: StartupContext) {
  return (Object.keys(left) as Array<keyof StartupContext>).every(key => left[key] === right[key])
}
