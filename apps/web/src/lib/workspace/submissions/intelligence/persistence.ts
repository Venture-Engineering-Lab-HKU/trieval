import type { SupabaseClient } from '@supabase/supabase-js'
import { parseSection, emptySection } from '../growth/contracts'
import { growthCommand, GrowthError } from '../growth/server'
import { discoveryStateSchema, activeAttempt, type DiscoveryKind, type DiscoveryState } from './contracts'
import { IntelligenceError } from './errors'

export const sectionFor = (kind: DiscoveryKind) => kind === 'companies' ? 'competitors' as const : 'opportunities' as const
export async function readDiscovery(db: SupabaseClient, versionId: string, kind: DiscoveryKind) {
  const section = sectionFor(kind)
  const { data, error } = await db.from('submission_growth_sections').select('data,revision,updated_at').eq('deck_id', versionId).eq('section', section).maybeSingle()
  if (error) throw new IntelligenceError('Saved research is unavailable. Reload before starting a new search.')
  const document = data ? parseSection(section, data.data) : emptySection(section)
  return { document, revision: data?.revision || 0, state: discoveryStateSchema.parse(document.discovery) }
}
export async function saveDiscovery(db: SupabaseClient, versionId: string, kind: DiscoveryKind, current: Awaited<ReturnType<typeof readDiscovery>>, state: DiscoveryState) {
  const section = sectionFor(kind)
  const result = await growthCommand(db, 'save_submission_growth_section', { p_deck: versionId, p_section: section,
    p_revision: current.revision, p_data: { ...current.document, discovery: discoveryStateSchema.parse(state) } })
  if (result.write_committed !== true || result.deck_id !== versionId || result.section !== section || result.revision !== current.revision + 1) {
    throw new GrowthError('Search save could not be confirmed. Reload saved results before searching again.', 503, 'unknown')
  }
}
export function claimedState(current: DiscoveryState, requestId: string, actorId: string, now = Date.now()): DiscoveryState {
  if (activeAttempt(current, now)) throw new IntelligenceError('A search is already running. Check its results before starting another.', 409, 'running')
  const recentRequests = current.recentRequests.filter(row => now - Date.parse(row.at) < 24 * 60 * 60_000)
  if (recentRequests.filter(row => row.actorId === actorId).length >= 10 || recentRequests.length >= 100) {
    throw new IntelligenceError('This submission has reached its daily search allowance. Saved results and organizer links remain available.', 429, 'quota')
  }
  const at = new Date(now).toISOString()
  return { ...current, attempt: { requestId, actorId, startedAt: at, status: 'running', error: null }, recentRequests: [...recentRequests, { actorId, at }] }
}
