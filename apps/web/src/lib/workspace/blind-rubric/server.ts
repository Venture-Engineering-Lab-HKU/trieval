import type { SupabaseClient } from '@supabase/supabase-js'
import { BLIND_RUBRIC_CONFIG as CONFIG, BLIND_RUBRIC_RUNS_PER_DECK } from '@/lib/evaluation-agent/blind-rubric/config'
import { cleanRubricContext, compareWithBenchmark, knownVentureNames, rubricContextError, summarizeDeck, type RubricRun } from '@/lib/evaluation-agent/blind-rubric/core'
import { prepareDeck, readDeckPages, scoreDeck, type RubricModel } from '@/lib/evaluation-agent/blind-rubric/run'
import type { RubricBoard, RubricBoardRow } from './contracts'

// Reads and writes the blind rubric study for one team (migration 57).
// Callers check team access first; db is the service-role client.

type DeckRow = { deck_id: string; team_id: string | null; file_url: string | null; created_at: string; teams: { team_name: string | null } | null }

function list<T>(result: { data: unknown; error: { message?: string } | null }, what: string): T[] {
  if (result.error || !Array.isArray(result.data)) throw new Error(`Rubric ${what} unavailable${result.error?.message ? `: ${result.error.message}` : ''}`)
  return result.data as T[]
}

/** The latest deck of each startup in the team. */
async function latestDecks(db: SupabaseClient, cohortId: string): Promise<DeckRow[]> {
  const decks = list<DeckRow>(await db.from('decks').select('deck_id, team_id, file_url, created_at, teams(team_name)').eq('cohort_id', cohortId), 'decks')
  const latest = new Map<string, DeckRow>()
  for (const deck of decks) {
    const key = deck.team_id ?? deck.deck_id
    const current = latest.get(key)
    if (!current || deck.created_at > current.created_at) latest.set(key, deck)
  }
  return [...latest.values()].sort((a, b) => (a.teams?.team_name ?? '').localeCompare(b.teams?.team_name ?? ''))
}

async function inChunks<T>(ids: string[], read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let index = 0; index < ids.length; index += 100) out.push(...await read(ids.slice(index, index + 100)))
  return out
}

type RunRow = RubricRun & { scores: Record<string, number> | null }

async function readRuns(db: SupabaseClient, deckIds: string[]): Promise<RunRow[]> {
  return inChunks(deckIds, async (ids) => list<RunRow>(await db
    .from('blind_rubric_runs')
    .select('deck_id, order_key, run_number, status, scores')
    .eq('rubric_version', CONFIG.version)
    .in('deck_id', ids), 'runs'))
}

const okRun = (run: { status: string }) => run.status === 'ok' || run.status === 'repaired'

/** The team's own programme context line (migration 58), or null. */
async function savedContext(db: SupabaseClient, cohortId: string): Promise<string | null> {
  const { data, error } = await db.from('cohorts').select('rubric_context').eq('cohort_id', cohortId).maybeSingle()
  if (error) throw new Error(`Rubric context unavailable: ${error.message}`)
  return cleanRubricContext((data as { rubric_context?: unknown } | null)?.rubric_context)
}

export class RubricContextError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/**
 * Sets the team's programme context (null = the default). Locked once any of
 * the team's decks has scores, so a team is never scored under two contexts.
 */
export async function saveRubricContext(db: SupabaseClient, cohortId: string, value: unknown): Promise<{ context: string; customContext: boolean }> {
  const context = cleanRubricContext(value)
  const problem = rubricContextError(context)
  if (problem) throw new RubricContextError(problem, 400)
  const current = await savedContext(db, cohortId)
  if (current === context) return { context: context ?? CONFIG.defaultContext, customContext: Boolean(context) }
  const runs = await db.from('blind_rubric_runs').select('run_id', { count: 'exact', head: true }).eq('cohort_id', cohortId).eq('rubric_version', CONFIG.version)
  if (runs.error) throw new Error(`Rubric runs unavailable: ${runs.error.message}`)
  if (runs.count) throw new RubricContextError('This team already has rubric scores, so its context is locked.', 409)
  const { error } = await db.from('cohorts').update({ rubric_context: context }).eq('cohort_id', cohortId)
  if (error) throw new Error(`Could not save the rubric context: ${error.message}`)
  return { context: context ?? CONFIG.defaultContext, customContext: Boolean(context) }
}

function plannedRuns() {
  return Object.keys(CONFIG.orders).flatMap((order_key) => Array.from({ length: CONFIG.runsPerOrder }, (_, index) => ({ order_key, run_number: index + 1 })))
}

export async function readRubricBoard(db: SupabaseClient, cohortId: string): Promise<RubricBoard> {
  const decks = await latestDecks(db, cohortId)
  const ids = decks.map((deck) => deck.deck_id)
  const runs = await readRuns(db, ids)
  const context = await savedContext(db, cohortId)
  const prepared = await inChunks(ids, async (chunk) => list<{ deck_id: string; hidden_counts: Record<string, number>; leftover_names: string[]; pages_from_images: number[] }>(await db
    .from('blind_rubric_decks')
    .select('deck_id, hidden_counts, leftover_names, pages_from_images')
    .eq('rubric_version', CONFIG.version)
    .in('deck_id', chunk), 'decks'))
  const benchmarks = await inChunks(ids, async (chunk) => list<{ deck_id: string; source: string; scale: string | null; scores: Record<string, number>; recommended: boolean | null; imported_at: string }>(await db
    .from('benchmark_scores')
    .select('deck_id, source, scale, scores, recommended, imported_at')
    .in('deck_id', chunk), 'benchmark scores'))

  const runsByDeck = new Map<string, RunRow[]>()
  for (const run of runs) runsByDeck.set(run.deck_id, [...(runsByDeck.get(run.deck_id) ?? []), run])
  const preparedByDeck = new Map(prepared.map((row) => [row.deck_id, row]))
  // One benchmark per deck on the tab: the most recently imported source.
  const benchmarkByDeck = new Map<string, (typeof benchmarks)[number]>()
  for (const row of benchmarks) {
    const current = benchmarkByDeck.get(row.deck_id)
    if (!current || row.imported_at > current.imported_at) benchmarkByDeck.set(row.deck_id, row)
  }

  const rows: RubricBoardRow[] = decks.map((deck) => {
    const deckRuns = runsByDeck.get(deck.deck_id) ?? []
    const prep = preparedByDeck.get(deck.deck_id)
    const bench = benchmarkByDeck.get(deck.deck_id)
    return {
      deckId: deck.deck_id,
      startup: deck.teams?.team_name || 'Untitled startup',
      ...summarizeDeck(deckRuns),
      failed: deckRuns.filter((run) => run.status === 'failed').length,
      hidden: prep?.hidden_counts ?? null,
      leftover: prep?.leftover_names ?? [],
      pagesFromImages: prep?.pages_from_images ?? [],
      benchmark: bench ? { source: bench.source, scale: bench.scale, scores: bench.scores ?? {}, recommended: bench.recommended } : null,
    }
  })

  const orderMeans: Record<string, number | null> = {}
  for (const order of Object.keys(CONFIG.orders)) {
    const values = rows.map((row) => row.byOrder[order]?.overall).filter((value): value is number => typeof value === 'number')
    orderMeans[order] = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  }

  return {
    version: CONFIG.version,
    name: CONFIG.name,
    model: CONFIG.model.model,
    criteria: CONFIG.criteria.map((criterion) => ({ id: criterion.id, label: criterion.label })),
    context: context ?? CONFIG.defaultContext,
    customContext: Boolean(context),
    contextLocked: runs.length > 0,
    runsPerDeck: BLIND_RUBRIC_RUNS_PER_DECK,
    rows,
    remaining: rows.filter((row) => row.calls < BLIND_RUBRIC_RUNS_PER_DECK).length,
    benchmarkSources: [...new Set(benchmarks.map((row) => row.source))],
    comparisons: compareWithBenchmark(rows.map((row) => ({ means: row.means, benchmark: row.benchmark?.scores ?? null }))),
    orderMeans,
  }
}

async function deckBytes(fileUrl: string): Promise<Uint8Array> {
  const response = await fetch(fileUrl)
  if (!response.ok) throw new Error(`Deck download failed (HTTP ${response.status})`)
  return new Uint8Array(await response.arrayBuffer())
}

/** Hidden-name text for one deck: saved once per rubric version, then reused. */
async function hiddenText(db: SupabaseClient, cohortId: string, deck: DeckRow, founders: string[], model?: RubricModel): Promise<string> {
  const saved = await db.from('blind_rubric_decks').select('hidden_text').eq('deck_id', deck.deck_id).eq('rubric_version', CONFIG.version).maybeSingle()
  if (saved.data?.hidden_text) return saved.data.hidden_text as string
  if (!deck.file_url) throw new Error('The deck has no file')
  if (!/\.pdf(?:$|\?)/i.test(deck.file_url)) throw new Error('Only PDF decks can be scored on this rubric')
  const pages = await readDeckPages(await deckBytes(deck.file_url))
  const prepared = await prepareDeck({ deck: pages, knownVentureNames: knownVentureNames(deck.teams?.team_name), knownPersonNames: founders, model })
  const { error } = await db.from('blind_rubric_decks').upsert({
    deck_id: deck.deck_id,
    rubric_version: CONFIG.version,
    cohort_id: cohortId,
    hidden_text: prepared.text,
    hidden_counts: prepared.hide.hidden,
    leftover_names: prepared.hide.leftover,
    pages_from_images: prepared.readFromImages,
    usage: prepared.usage,
  })
  if (error) throw new Error(`Could not save the hidden-name text: ${error.message}`)
  return prepared.text
}

export type RubricBatchResult = { scored: Array<{ deckId: string; startup: string; ok: number; failed: number; error?: string }>; remaining: number }

/** Scores up to `limit` decks that still miss runs, all at once. */
export async function runRubricBatch(db: SupabaseClient, cohortId: string, input: { userId: string | null; limit?: number; model?: RubricModel }): Promise<RubricBatchResult> {
  const decks = await latestDecks(db, cohortId)
  const runs = await readRuns(db, decks.map((deck) => deck.deck_id))
  const done = new Set(runs.filter(okRun).map((run) => `${run.deck_id}|${run.order_key}|${run.run_number}`))
  const missingFor = (deckId: string) => plannedRuns().filter((run) => !done.has(`${deckId}|${run.order_key}|${run.run_number}`))
  const waiting = decks.filter((deck) => missingFor(deck.deck_id).length)
  const limit = Math.max(1, Math.min(input.limit ?? CONFIG.batch.decksPerRequest, CONFIG.batch.decksPerRequest))
  const batch = waiting.slice(0, limit)
  const context = await savedContext(db, cohortId) ?? CONFIG.defaultContext

  const entries = await db.from('competition_entries').select('team_id, founder_name').eq('cohort_id', cohortId)
  const foundersByTeam = new Map<string, string[]>()
  for (const entry of (entries.data ?? []) as Array<{ team_id: string; founder_name: string }>) {
    foundersByTeam.set(entry.team_id, [...(foundersByTeam.get(entry.team_id) ?? []), entry.founder_name])
  }

  const scored = await Promise.all(batch.map(async (deck) => {
    const startup = deck.teams?.team_name || 'Untitled startup'
    try {
      const text = await hiddenText(db, cohortId, deck, deck.team_id ? foundersByTeam.get(deck.team_id) ?? [] : [], input.model)
      const results = await scoreDeck({ text, missing: missingFor(deck.deck_id), model: input.model, context })
      const { error } = await db.from('blind_rubric_runs').upsert(results.map((result) => ({
        deck_id: deck.deck_id,
        cohort_id: cohortId,
        rubric_version: CONFIG.version,
        order_key: result.order_key,
        run_number: result.run_number,
        status: result.status,
        model: result.model,
        temperature: CONFIG.model.temperature,
        context,
        scores: result.scores ? Object.fromEntries(Object.entries(result.scores).map(([id, value]) => [id, value.score])) : null,
        reasons: result.scores ? Object.fromEntries(Object.entries(result.scores).map(([id, value]) => [id, value.reason])) : null,
        raw_reply: result.raw,
        error: result.error,
        usage: result.usage,
        created_by: input.userId,
        created_at: new Date().toISOString(),
      })), { onConflict: 'deck_id,rubric_version,order_key,run_number' })
      if (error) throw new Error(`Could not save the scores: ${error.message}`)
      return { deckId: deck.deck_id, startup, ok: results.filter(okRun).length, failed: results.filter((result) => result.status === 'failed').length }
    } catch (error) {
      console.error('[blind-rubric] deck failed', deck.deck_id, error instanceof Error ? error.message : error)
      return { deckId: deck.deck_id, startup, ok: 0, failed: 0, error: error instanceof Error ? error.message.slice(0, 200) : 'Scoring failed' }
    }
  }))

  return { scored, remaining: Math.max(0, waiting.length - scored.filter((row) => !row.error && !row.failed).length) }
}

export type BenchmarkInputRow = {
  startup?: string
  ref?: string
  deckId?: string
  scores: Record<string, number>
  recommended?: boolean | null
  comment?: string | null
}

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g, ' ').trim()

/**
 * Saves human scores for the team's latest decks. A row matches by deck id,
 * by a reference code the startup name starts with ("C8049"), or by name.
 */
export async function importBenchmarkScores(db: SupabaseClient, cohortId: string, input: { source: string; scale: string | null; rows: BenchmarkInputRow[]; userId: string | null }) {
  const decks = await latestDecks(db, cohortId)
  const unmatched: string[] = []
  const records: Record<string, unknown>[] = []
  for (const row of input.rows) {
    const name = (deck: DeckRow) => norm(deck.teams?.team_name ?? '')
    const deck = (row.deckId && decks.find((item) => item.deck_id === row.deckId))
      || (row.ref && decks.find((item) => name(item).startsWith(norm(row.ref!) + ' ') || name(item) === norm(row.ref!)))
      || (row.startup && (decks.find((item) => name(item) === norm(row.startup!)) || decks.find((item) => knownVentureNames(item.teams?.team_name).some((known) => norm(known) === norm(row.startup!)))))
    if (!deck) {
      unmatched.push(row.ref || row.startup || row.deckId || '(no name)')
      continue
    }
    const scores = Object.fromEntries(Object.entries(row.scores ?? {}).filter(([, value]) => typeof value === 'number' && Number.isFinite(value)))
    records.push({
      deck_id: deck.deck_id,
      cohort_id: cohortId,
      source: input.source,
      scale: input.scale,
      scores,
      recommended: typeof row.recommended === 'boolean' ? row.recommended : null,
      comment: row.comment ? String(row.comment).slice(0, 4000) : null,
      imported_by: input.userId,
      imported_at: new Date().toISOString(),
    })
  }
  if (records.length) {
    const { error } = await db.from('benchmark_scores').upsert(records, { onConflict: 'deck_id,source' })
    if (error) throw new Error(`Could not save the benchmark scores: ${error.message}`)
  }
  return { saved: records.length, unmatched }
}
