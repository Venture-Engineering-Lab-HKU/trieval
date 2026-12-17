import type { SupabaseClient } from '@supabase/supabase-js'
import { startEvaluationJob } from '@/lib/evaluation-agent/job-runner'
import { queueEvaluation } from '@/lib/evaluation-agent/dispatch'
import { COMPETITION_SUBMIT_CONFIG as CONFIG } from './config'
import type { PublicCompetition, PublicEntry, SubmitResult } from './contracts'
import { competitionState, hashToken, newToken, uploadPath, type EntryInput } from './rules'

// Server side of the founder submit link (migration 56). Every call here uses
// the service-role client: founders have no account, so the link's token and
// the founder's private replace token are the only keys.

const BUCKET = 'pitch-decks'

export class SubmitError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export type CompetitionRow = {
  cohort_id: string
  name: string
  description: string | null
  status: string | null
  submission_opens_at: string | null
  submission_closes_at: string | null
  tracks: string[] | null
  admin_user_id: string | null
  created_by: string
}

type EntryRow = {
  entry_id: string
  team_id: string
  founder_name: string
  teams: { team_name: string | null; track: string | null } | Array<{ team_name: string | null; track: string | null }> | null
}

const one = <T,>(value: T | T[] | null | undefined): T | null => !value ? null : Array.isArray(value) ? value[0] ?? null : value

export async function readCompetition(db: SupabaseClient, token: string): Promise<CompetitionRow | null> {
  const { data, error } = await db
    .from('cohorts')
    .select('cohort_id, name, description, status, submission_opens_at, submission_closes_at, tracks, admin_user_id, created_by')
    .eq('submit_token', token)
    .maybeSingle()
  if (error) throw new SubmitError('This competition could not be loaded.', 500)
  return data as CompetitionRow | null
}

export function publicCompetition(row: CompetitionRow, now = Date.now()): PublicCompetition {
  return {
    name: row.name,
    description: row.description?.trim() || null,
    opensAt: row.submission_opens_at,
    closesAt: row.submission_closes_at,
    tracks: row.tracks ?? [],
    state: competitionState({ status: row.status, opensAt: row.submission_opens_at, closesAt: row.submission_closes_at }, now),
  }
}

function assertOpen(row: CompetitionRow) {
  const state = publicCompetition(row).state
  if (state === 'closed') throw new SubmitError('Submissions are closed.', 409)
  if (state === 'not-open') throw new SubmitError('Submissions are not open yet.', 409)
}

async function findEntry(db: SupabaseClient, cohortId: string, editToken: string): Promise<EntryRow | null> {
  const { data, error } = await db
    .from('competition_entries')
    .select('entry_id, team_id, founder_name, teams(team_name, track)')
    .eq('cohort_id', cohortId)
    .eq('edit_token_hash', hashToken(editToken))
    .maybeSingle()
  if (error) throw new SubmitError('Your entry could not be loaded.', 500)
  return data as EntryRow | null
}

async function teamDecks(db: SupabaseClient, teamId: string) {
  const { data, error } = await db.from('decks').select('deck_id, branch_order, created_at').eq('team_id', teamId).order('created_at', { ascending: false })
  if (error) throw new SubmitError('Your entry could not be loaded.', 500)
  return (data ?? []) as Array<{ deck_id: string; branch_order: number | null; created_at: string }>
}

/** A founder's own entry, read with their private replace token. */
export async function readPublicEntry(db: SupabaseClient, row: CompetitionRow, editToken: string): Promise<PublicEntry | null> {
  const entry = await findEntry(db, row.cohort_id, editToken)
  if (!entry) return null
  const decks = await teamDecks(db, entry.team_id)
  const team = one(entry.teams)
  return {
    startupName: team?.team_name || 'Your startup',
    founderName: entry.founder_name,
    track: team?.track || null,
    submittedAt: decks[0]?.created_at ?? '',
    versions: decks.length,
  }
}

/** A one-time upload address for one PDF, so the file goes straight to storage. */
export async function createUpload(db: SupabaseClient, row: CompetitionRow, size: unknown, type: unknown) {
  assertOpen(row)
  if (type !== 'application/pdf') throw new SubmitError('Upload a PDF.')
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) throw new SubmitError('Upload a PDF.')
  if (size > CONFIG.maxFileBytes) throw new SubmitError(`The PDF is over ${Math.round(CONFIG.maxFileBytes / 1024 / 1024)} MB.`)
  const path = uploadPath(row.cohort_id)
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path)
  if (error || !data?.token) throw new SubmitError('Upload is unavailable. Try again.', 503)
  return { path, token: data.token }
}

async function uploadedSize(db: SupabaseClient, path: string): Promise<number | null> {
  const slash = path.lastIndexOf('/')
  const { data, error } = await db.storage.from(BUCKET).list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 1 })
  if (error) throw new SubmitError('Your upload could not be checked. Try again.', 503)
  const file = data?.find((item) => item.name === path.slice(slash + 1))
  const size = file?.metadata && typeof file.metadata.size === 'number' ? file.metadata.size : null
  return file ? size ?? 0 : null
}

async function startScoring(db: SupabaseClient, input: { deckId: string; teamId: string; cohortId: string; ownerId: string }) {
  try {
    const jobId = await startEvaluationJob({
      db,
      payload: {
        deckId: input.deckId,
        teamId: input.teamId,
        cohortId: input.cohortId,
        createdByUserId: input.ownerId,
        mode: 'standard',
        evaluationDepth: 'fast',
        reviewerSelection: 'random',
        requestedJudgeIds: [],
        avoidPreviousJudges: false,
        userNotes: null,
      },
    })
    await queueEvaluation(db, { jobId, deckId: input.deckId })
  } catch (error) {
    // The deck is saved; the leaderboard lists it as not scored for a manager to re-run.
    console.error('[submit-link] Scoring could not start:', error instanceof Error ? error.message : error)
  }
}

/** Saves a founder's deck: a new startup, or a new version of their own entry. */
export async function submitEntry(db: SupabaseClient, row: CompetitionRow, input: EntryInput, editToken: string | null): Promise<SubmitResult> {
  assertOpen(row)
  const size = await uploadedSize(db, input.path)
  if (size === null) throw new SubmitError('Upload your deck again.')
  if (size > CONFIG.maxFileBytes) {
    await db.storage.from(BUCKET).remove([input.path])
    throw new SubmitError(`The PDF is over ${Math.round(CONFIG.maxFileBytes / 1024 / 1024)} MB.`)
  }
  const ownerId = row.admin_user_id || row.created_by
  const fileUrl = db.storage.from(BUCKET).getPublicUrl(input.path).data.publicUrl

  let teamId: string
  let token = editToken
  let order = 1
  if (editToken) {
    const entry = await findEntry(db, row.cohort_id, editToken)
    if (!entry) throw new SubmitError('This replace link is not valid.', 404)
    teamId = entry.team_id
    order = Math.max(0, ...(await teamDecks(db, teamId)).map((deck) => deck.branch_order ?? 1)) + 1
    const [team, saved] = await Promise.all([
      db.from('teams').update({ team_name: input.startupName, track: input.track }).eq('team_id', teamId),
      db.from('competition_entries').update({ founder_name: input.founderName, ...(input.email ? { founder_email: input.email } : {}) }).eq('entry_id', entry.entry_id),
    ])
    if (team.error || saved.error) throw new SubmitError('Your entry could not be saved. Try again.', 500)
  } else {
    const { count, error: countError } = await db.from('competition_entries').select('entry_id', { count: 'exact', head: true }).eq('cohort_id', row.cohort_id)
    if (countError) throw new SubmitError('Your entry could not be saved. Try again.', 500)
    if ((count ?? 0) >= CONFIG.maxEntries) throw new SubmitError('This competition is full.', 409)
    const { data: team, error: teamError } = await db
      .from('teams')
      .insert({ team_name: input.startupName, track: input.track, owner_user_id: ownerId, created_by_user_id: ownerId })
      .select('team_id')
      .single()
    if (teamError || !team) throw new SubmitError('Your entry could not be saved. Try again.', 500)
    teamId = team.team_id as string
    token = newToken()
    const { error: entryError } = await db.from('competition_entries').insert({
      cohort_id: row.cohort_id, team_id: teamId, founder_name: input.founderName, founder_email: input.email, edit_token_hash: hashToken(token),
    })
    if (entryError) {
      await db.from('teams').delete().eq('team_id', teamId)
      throw new SubmitError('Your entry could not be saved. Try again.', 500)
    }
  }

  const { data: deck, error: deckError } = await db
    .from('decks')
    .insert({
      team_id: teamId,
      version: order === 1 ? 'before' : 'after',
      file_url: fileUrl,
      status: 'uploaded',
      submitted_by_user_id: ownerId,
      requested_evaluation_mode: 'ai',
      requested_at: new Date().toISOString(),
      branch_name: order === 1 ? 'Initial pitch' : `Version ${order}`,
      branch_order: order,
      content_type: 'pdf',
      source_type: 'upload',
      cohort_id: row.cohort_id,
    })
    .select('deck_id')
    .single()
  if (deckError || !deck) throw new SubmitError('Your deck could not be saved. Try again.', 500)

  await startScoring(db, { deckId: deck.deck_id as string, teamId, cohortId: row.cohort_id, ownerId })
  return { editToken: token as string, replaced: Boolean(editToken) }
}
