import type { SupabaseClient } from '@supabase/supabase-js'
import { emptyStartupContext, type StartupContext } from './contracts'
import { GrowthError } from './server'

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const meaningful = (value: unknown, max = 1000) => typeof value === 'string'
  && !/^(unknown|not stated|not available|n\/a|reviewed directly\b|the original uploaded material\b)/i.test(value.trim()) ? value.trim().slice(0, max) : ''

export type SubmissionResearchSource = { context: StartupContext; sourceText?: string; material?: { url: string; contentType: 'pdf' | 'image' } }

/** New and older saved evidence can both describe a pitch. A report or evaluation
 * version is never a prerequisite for discovery. */
export function contextFromEvidence(row: unknown): StartupContext {
  const source = record(row), structured = record(source.structured_evidence)
  const ledger = record(source.shared_evidence_ledger || record(source.raw_model_output).shared_evidence_ledger)
  const observations = (Array.isArray(ledger.categories) ? ledger.categories : []).flatMap(category => {
    const criteria = record(category).criteria
    return (Array.isArray(criteria) ? criteria : []).flatMap(criterion => {
      const value = record(criterion), observation = meaningful(value.observation, 650)
      return value.status === 'assessable' && observation ? [`${String(value.criterion_id || '').replace(/_/g, ' ')}: ${observation}`] : []
    })
  })
  const description = [meaningful(structured.summary), meaningful(structured.problem), meaningful(structured.solution), ...observations]
    .filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join('\n').slice(0, 1800)
  return { ...emptyStartupContext(), name: meaningful(structured.startup_name, 120), description, market: meaningful(structured.market, 350) }
}

export function legacyReportText(rows: unknown[]): string {
  return rows.flatMap(row => {
    const value = record(row), raw = record(value.raw_response)
    const canonical = record(raw.canonical_evidence)
    const criteria = Array.isArray(canonical.criteria) ? canonical.criteria : []
    return [meaningful(value.visual_grounding, 1500), meaningful(raw.overall_visual_grounding, 1500),
      ...criteria.map(item => meaningful(record(item).observation, 650)),
      ...Object.values(record(value.criterion_reasoning)).map(item => meaningful(item, 650))]
  }).filter(Boolean).join('\n').slice(0, 12000)
}

export async function readSubmissionSource(db: SupabaseClient, versionId: string): Promise<SubmissionResearchSource> {
  const evidence = await db.from('evaluation_evidence')
    .select('structured_evidence,shared_evidence_ledger:raw_model_output->shared_evidence_ledger,evaluation_jobs!inner(status,created_at)').eq('deck_id', versionId)
    .in('evaluation_jobs.status', ['completed', 'partial']).order('created_at', { ascending: false }).order('evidence_id', { ascending: false }).limit(3)
  if (!evidence.error) for (const row of evidence.data || []) {
    const context = contextFromEvidence(row)
    if (context.description.length >= 40) return { context }
  }
  const { data, error } = await db.from('decks').select('file_url,content_type,extracted_text,teams(team_name)').eq('deck_id', versionId).limit(1)
  if (error) throw new GrowthError('The existing pitch could not be loaded. Try again in a moment.')
  const deck = data?.[0]
  if (!deck) throw new GrowthError('This pitch is no longer available.', 404)
  const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
  const context = { ...emptyStartupContext(), name: meaningful(record(team).team_name, 120) }
  const fromText = (text: string): SubmissionResearchSource => ({ context: { ...context, description: text.slice(0, 1800) }, sourceText: text.slice(0, 12000) })
  const extracted = meaningful(deck.extracted_text, 12000)
  if (extracted.length >= 40) return fromText(extracted)

  // Old PDFs and direct-provider reports predate the shared-evidence ledger.
  // Every fallback stays filtered to the same authorized canonical deck.
  const [parsed, reviews, video] = await Promise.all([
    db.from('deck_parse_jobs').select('combined_markdown').eq('deck_id', versionId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1),
    db.from('reviewer_rubric_evaluations').select('visual_grounding,criterion_reasoning,raw_response,evaluation_reports!inner(deck_id)')
      .eq('evaluation_reports.deck_id', versionId).order('created_at', { ascending: false }).limit(25),
    deck.content_type === 'video' ? db.from('video_analyses').select('summary,evidence_text,transcript_text').eq('deck_id', versionId).limit(1) : Promise.resolve({ data: [], error: null }),
  ])
  const text = (!parsed.error && meaningful(parsed.data?.[0]?.combined_markdown, 12000))
    || (!video.error && [meaningful(video.data?.[0]?.summary, 3000), meaningful(video.data?.[0]?.evidence_text, 6000), meaningful(video.data?.[0]?.transcript_text, 6000)].filter(Boolean).join('\n'))
    || ''
  if (text.length >= 40) return fromText(text)
  const legacy = !reviews.error ? legacyReportText(reviews.data || []) : ''
  // Generic old critique can be long without identifying a business. Prefer the
  // actual file over such feedback whenever the original material is available.
  if (deck.file_url && deck.content_type !== 'video') return { ...(legacy.length >= 40 ? fromText(legacy) : { context }), material: { url: deck.file_url, contentType: deck.content_type === 'image' ? 'image' : 'pdf' } }
  if (legacy.length >= 40) return fromText(legacy)
  throw new GrowthError('No readable pitch material is available for discovery. Check that the saved file or video transcript is accessible.', 422)
}

export async function readSubmissionContext(db: SupabaseClient, versionId: string) {
  return (await readSubmissionSource(db, versionId)).context
}
