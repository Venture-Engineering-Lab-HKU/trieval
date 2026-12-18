import type { SupabaseClient } from '@supabase/supabase-js'

// A team manager renames one startup (a teams row) in their team. The startup
// must have a deck in the team. When it also has decks outside the team (a
// founder who entered elsewhere too), only a system admin may rename it, since
// the name shows everywhere. A founder who resubmits through the team's submit
// link sets the name again from their form.

export const STARTUP_NAME_MAX = 255

export function cleanStartupName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function startupNameError(value: unknown): string | null {
  if (typeof value !== 'string' || !cleanStartupName(value)) return 'Enter a startup name'
  if (cleanStartupName(value).length > STARTUP_NAME_MAX) return `Keep the name to ${STARTUP_NAME_MAX} characters`
  return null
}

export type RenameStartupResult =
  | { ok: true; teamId: string; name: string }
  | { ok: false; status: 404 | 409; error: string }

export async function renameStartup(db: SupabaseClient, input: {
  cohortId: string
  teamId: string
  name: string
  anyTeam: boolean
}): Promise<RenameStartupResult> {
  const name = cleanStartupName(input.name)
  const { data: decks, error: decksError } = await db.from('decks').select('deck_id, cohort_id').eq('team_id', input.teamId)
  if (decksError) throw new Error(`decks: ${decksError.message}`)
  const rows = (decks ?? []) as { deck_id: string; cohort_id: string | null }[]
  if (!rows.some((deck) => deck.cohort_id === input.cohortId)) {
    return { ok: false, status: 404, error: 'Startup not found in this team' }
  }
  if (!input.anyTeam && rows.some((deck) => deck.cohort_id !== input.cohortId)) {
    return { ok: false, status: 409, error: 'This startup also submitted outside this team. Ask an admin to rename it.' }
  }

  const { error: updateError } = await db.from('teams').update({ team_name: name }).eq('team_id', input.teamId)
  if (updateError) throw new Error(`teams: ${updateError.message}`)

  // The Rubric tab keeps each deck's text with the startup's name hidden.
  // Drop it so the next scoring hides the new name too. Saved scores stay.
  const { error: cacheError } = await db.from('blind_rubric_decks').delete().in('deck_id', rows.map((deck) => deck.deck_id))
  if (cacheError) console.error('[startup-rename] could not clear hidden deck text', cacheError.message)

  return { ok: true, teamId: input.teamId, name }
}
