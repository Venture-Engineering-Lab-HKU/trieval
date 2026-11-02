import type { SupabaseClient } from '@supabase/supabase-js'
import { readSubmissionSource, type SubmissionResearchSource } from '@/lib/workspace/submissions/growth/submission-context'
import { inquirySchema } from './contracts'
import { IntelligenceError } from './errors'

export function submissionQuery(source: SubmissionResearchSource) {
  const { name, description, market, customer, geography } = source.context
  if (!description || description.trim().length < 12) return ''
  const value = [name, description, market, customer, geography].filter(Boolean).join('\n').slice(0, 1200)
  return inquirySchema.safeParse(value).success ? value : ''
}

/** Called after the search claim. Existing text needs no model or file download. */
export async function readResearchQuery(db: SupabaseClient, versionId: string) {
  const source = await readSubmissionSource(db, versionId)
  let query = submissionQuery(source)
  if (!query && source.material) {
    const { prepareResearchSource } = await import('@/lib/workspace/submissions/growth/material-context')
    query = submissionQuery(await prepareResearchSource(db, source))
  }
  if (!query) throw new IntelligenceError('We could not read the business details in this submission. Check that its saved pitch or transcript is readable, then try again.', 422, 'context')
  return query
}
