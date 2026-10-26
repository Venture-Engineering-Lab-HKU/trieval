import type { SupabaseClient } from '@supabase/supabase-js'
import { emptyStartupContext, type StartupContext } from './contracts'
import { GrowthError } from './server'

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const meaningful = (value: unknown, max = 1000) => typeof value === 'string'
  && !/^(unknown|not stated|not available|n\/a|reviewed directly\b|the original uploaded material\b)/i.test(value.trim()) ? value.trim().slice(0, max) : ''

/** Read facts already extracted from this version, including the default judge
 * pipeline's canonical observations. Placeholder material-reader text is never
 * a business description. No material download or evaluation change is needed. */
export function contextFromEvidence(row: unknown): StartupContext {
  const source = record(row), structured = record(source.structured_evidence)
  const ledger = record(source.shared_evidence_ledger || record(source.raw_model_output).shared_evidence_ledger)
  const observations = (Array.isArray(ledger.categories) ? ledger.categories : []).flatMap(category => {
    const criteria = record(category).criteria
    return (Array.isArray(criteria) ? criteria : []).flatMap(criterion => {
      const value = record(criterion)
      const observation = meaningful(value.observation, 650)
      return value.status === 'assessable' && observation ? [`${String(value.criterion_id || '').replace(/_/g, ' ')}: ${observation}`] : []
    })
  })
  const description = [meaningful(structured.summary), meaningful(structured.problem), meaningful(structured.solution), ...observations]
    .filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join('\n').slice(0, 1800)
  return { ...emptyStartupContext(), name: meaningful(structured.startup_name, 120), description, market: meaningful(structured.market, 350) }
}

export async function readSubmissionContext(db: SupabaseClient, versionId: string) {
  const { data, error } = await db.from('evaluation_evidence')
    .select('structured_evidence,shared_evidence_ledger:raw_model_output->shared_evidence_ledger,evaluation_jobs!inner(status,created_at)').eq('deck_id', versionId)
    .in('evaluation_jobs.status', ['completed', 'partial']).order('created_at', { ascending: false }).order('evidence_id', { ascending: false }).limit(1)
  if (error) throw new GrowthError('The deck analysis could not be loaded. Try again in a moment.')
  const context = contextFromEvidence(data?.[0])
  if (context.description.length < 20) throw new GrowthError('Complete an evaluation of this version so we can find competitors and programs from your deck.', 422)
  return context
}
