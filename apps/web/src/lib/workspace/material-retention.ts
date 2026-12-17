import type { SupabaseClient } from '@supabase/supabase-js'
import { materialAccessConfig } from './material-storage'

type DueObjectRow = { deck_id: string; bucket_id: string | null; object_name: string | null }

export type MaterialDeletionBatch = {
  /** Decks marked as cleaned up in this batch. */
  decks: number
  /** Storage objects removed. */
  files: number
  /** Objects Storage refused to remove; their decks wait for the next run. */
  failedFiles: number
  /** True when fewer decks were due than the batch size. */
  done: boolean
}

const REMOVE_CHUNK = 500

/**
 * One clean-up batch for competitions past `cohorts.decks_delete_after`
 * (migration 55). Removes each due deck's deck/video/audio files through the
 * Storage API, then clears the deck's text copies and marks it. A deck whose
 * file could not be removed is left unmarked and retried next run. Files that
 * a deck outside the competition still uses are never returned for removal.
 * Needs a service-role client.
 */
export async function deleteDueCompetitionMaterial(
  db: SupabaseClient,
  limit: number = materialAccessConfig.deletionBatchSize,
): Promise<MaterialDeletionBatch> {
  const { data, error } = await db.rpc('due_competition_material', { p_limit: limit })
  if (error) throw new Error(`Could not list competition decks to delete: ${error.message}`)
  const rows = (Array.isArray(data) ? data : []) as DueObjectRow[]
  const deckIds = [...new Set(rows.map(row => row.deck_id))]
  if (deckIds.length === 0) return { decks: 0, files: 0, failedFiles: 0, done: true }

  const byBucket = new Map<string, Set<string>>()
  for (const row of rows) {
    if (!row.bucket_id || !row.object_name) continue
    const names = byBucket.get(row.bucket_id) ?? new Set<string>()
    names.add(row.object_name)
    byBucket.set(row.bucket_id, names)
  }

  const failed = new Set<string>()
  let files = 0
  for (const [bucket, names] of byBucket) {
    const paths = [...names]
    for (let start = 0; start < paths.length; start += REMOVE_CHUNK) {
      const chunk = paths.slice(start, start + REMOVE_CHUNK)
      const { data: removed, error: removeError } = await db.storage.from(bucket).remove(chunk)
      if (removeError) {
        chunk.forEach(path => failed.add(`${bucket}/${path}`))
        continue
      }
      files += Array.isArray(removed) ? removed.length : 0
    }
  }

  const blocked = new Set(rows
    .filter(row => row.bucket_id && row.object_name && failed.has(`${row.bucket_id}/${row.object_name}`))
    .map(row => row.deck_id))
  const finished = deckIds.filter(id => !blocked.has(id))
  let decks = 0
  if (finished.length > 0) {
    const { data: marked, error: finishError } = await db.rpc('finish_competition_material_deletion', { p_deck_ids: finished })
    if (finishError) throw new Error(`Deck files were removed but the decks could not be marked: ${finishError.message}`)
    decks = Number(marked) || 0
  }
  return { decks, files, failedFiles: failed.size, done: deckIds.length < limit }
}

/** Run batches until nothing is due or the per-run cap is reached. */
export async function runCompetitionMaterialCleanup(db: SupabaseClient) {
  const total = { decks: 0, files: 0, failedFiles: 0, batches: 0, done: false }
  while (total.batches < materialAccessConfig.deletionMaxBatchesPerRun) {
    const batch = await deleteDueCompetitionMaterial(db)
    total.batches += 1
    total.decks += batch.decks
    total.files += batch.files
    total.failedFiles += batch.failedFiles
    // Stop when nothing is left, or when a batch could not finish any deck.
    if (batch.done || batch.decks === 0) {
      total.done = batch.done
      break
    }
  }
  return total
}
