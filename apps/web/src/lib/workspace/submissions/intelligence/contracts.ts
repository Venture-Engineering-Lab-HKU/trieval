import { z } from 'zod'

export const discoveryKindSchema = z.enum(['companies', 'programs'])
export type DiscoveryKind = z.infer<typeof discoveryKindSchema>
export const companyProviderSchema = z.enum(['web', 'crunchbase'])
export type CompanyProvider = z.infer<typeof companyProviderSchema>
export const inquirySchema = z.string().trim().min(12, 'Describe the market or program you want to explore.').max(1200)
export function safeWebUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && url.hostname.includes('.') && !/^[\d.]+$/.test(url.hostname)
      && !/(?:^|\.)(?:localhost|local|internal|invalid|test)$/.test(url.hostname)
  } catch { return false }
}
const url = z.string().max(2000).refine(safeWebUrl)
export const companySchema = z.object({
  id: z.string().min(1).max(180), name: z.string().min(1).max(250),
  description: z.string().max(2000), website: url.nullable(), sourceUrl: url,
  source: companyProviderSchema.optional(), relevance: z.string().max(700).optional(),
  facts: z.array(z.object({ label: z.string().max(100), value: z.string().max(1000) })).max(8),
})
export const programSchema = z.object({
  id: z.string().min(1).max(180), name: z.string().min(1).max(250),
  organizer: z.string().max(120), kind: z.enum(['Accelerator', 'Competition', 'Startup program']),
  sourceUrl: url, description: z.string().max(1600),
  applicationStatus: z.enum(['Rolling applications', 'Published deadline', 'Check application dates']),
  deadlineDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  applicationEvidence: z.string().max(700),
})
export const snapshotSchema = z.object({
  requestId: z.string().uuid(), kind: discoveryKindSchema, query: inquirySchema,
  checkedAt: z.string().datetime(), companies: z.array(companySchema).max(12), programs: z.array(programSchema).max(16),
  notices: z.array(z.string().max(700)).max(10), consumedTokens: z.number().nonnegative().nullable(),
  provider: companyProviderSchema.optional(),
})
export const attemptSchema = z.object({
  requestId: z.string().uuid(), actorId: z.string().uuid(), startedAt: z.string().datetime(),
  status: z.enum(['running', 'completed', 'failed']), error: z.string().max(700).nullable(),
})
export const discoveryStateSchema = z.object({
  snapshot: snapshotSchema.nullable().default(null), attempt: attemptSchema.nullable().default(null),
  recentRequests: z.array(z.object({ actorId: z.string().uuid(), at: z.string().datetime() })).max(100).default([]),
}).default({ snapshot: null, attempt: null, recentRequests: [] })
export type Company = z.infer<typeof companySchema>
export type Program = z.infer<typeof programSchema>
export type DiscoverySnapshot = z.infer<typeof snapshotSchema>
export type DiscoveryState = z.infer<typeof discoveryStateSchema>
export const discoveryResponseSchema = z.object({
  state: discoveryStateSchema, query: z.string().max(1200), connected: z.boolean(), available: z.boolean(),
  crunchbaseAvailable: z.boolean().default(false),
})
export type DiscoveryResponse = z.infer<typeof discoveryResponseSchema>
// Longer than the route lifetime: a newer search cannot race a still-live writer.
export const ATTEMPT_LIFETIME_MS = 190_000
export function activeAttempt(state: DiscoveryState, now = Date.now()) {
  return state.attempt?.status === 'running' && now - Date.parse(state.attempt.startedAt) < ATTEMPT_LIFETIME_MS
}
