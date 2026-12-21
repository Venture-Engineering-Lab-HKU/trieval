'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import type { CohortDetail, Member } from '@/lib/workspace/team-workspace/contracts'
import { teamProfilePayload } from '../save-contracts'

// Team Setup's own commands, beside the settings controller: the founder
// submit link (on, off, tracks) and "Duplicate team" for the next round.

export type SubmitLinkSaved = { submit_token: string | null; tracks: string[] }

const json = (body: unknown, method: 'PUT' | 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function useTeamSetupCommands({ cohort, onLinkSaved, loadMembers }: {
  cohort: CohortDetail
  onLinkSaved: (saved: SubmitLinkSaved) => void
  /** Reads the team's people, for "Duplicate team". */
  loadMembers: () => Promise<Member[]>
}) {
  const [linkBusy, setLinkBusy] = useState(false)
  const [duplicating, setDuplicating] = useState(false)

  /** Saves a submit-link change and returns what was saved; throws with a message a person can read. */
  const saveLink = async (body: Record<string, unknown>): Promise<SubmitLinkSaved> => {
    const response = await authFetch(`/api/cohorts/${cohort.cohort_id}/submit-link`, json(body, 'PUT'))
    const payload = await response.json().catch(() => null) as (SubmitLinkSaved & { error?: string }) | null
    if (!response.ok || !payload) throw new Error(payload?.error || 'Failed to save the submit link')
    const saved = { submit_token: payload.submit_token, tracks: payload.tracks ?? [] }
    onLinkSaved(saved)
    return saved
  }

  const toggleLink = async (link: 'on' | 'off') => {
    setLinkBusy(true)
    try {
      await saveLink({ link })
      toast.success(link === 'on' ? 'Submit link turned on' : 'Submit link turned off')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save the submit link')
    } finally {
      setLinkBusy(false)
    }
  }

  /**
   * Next round: a new team with this one's scoring, template, tracks and
   * people. Decks stay here. Returns the new team's id, or null when the team
   * itself could not be created.
   */
  const duplicate = async (setup: { evaluationModePolicy: 'entrepreneur_choice' | 'locked'; lockedEvaluationMode: 'ai' | 'human' | 'hybrid'; profileId: string }): Promise<string | null> => {
    setDuplicating(true)
    try {
      const created = await authFetch('/api/cohorts', json({
        name: `${cohort.name} (next round)`, description: cohort.description ?? null, program_type: 'other',
        evaluation_mode_policy: setup.evaluationModePolicy, locked_evaluation_mode: setup.evaluationModePolicy === 'locked' ? setup.lockedEvaluationMode : null,
      }, 'POST'))
      const payload = await created.json().catch(() => ({})) as { cohort?: { cohort_id?: string }; cohort_id?: string; error?: string }
      const newId = payload.cohort?.cohort_id || payload.cohort_id
      if (!created.ok || !newId) throw new Error(payload.error || 'Could not create the new team')
      const steps: Array<Promise<Response>> = []
      if (setup.profileId !== SYSTEM_PROFILE_ID) steps.push(authFetch(`/api/cohorts/${newId}/settings`, json(teamProfilePayload(setup.profileId), 'PUT')))
      if ((cohort.tracks ?? []).length) steps.push(authFetch(`/api/cohorts/${newId}/submit-link`, json({ tracks: cohort.tracks }, 'PUT')))
      const people = await loadMembers().catch(() => [] as Member[])
      for (const role of ['evaluator', 'entrepreneur'] as const) {
        const emails = people.filter(member => member.role === role).map(member => member.profiles?.email).filter((email): email is string => Boolean(email))
        if (emails.length) steps.push(authFetch(`/api/cohorts/${newId}/invitations`, json({ emails, role }, 'POST')))
      }
      const results = await Promise.allSettled(steps)
      if (results.some(result => result.status === 'rejected' || !result.value.ok)) toast.warning('The new team was created, but some of its setup or people could not be copied. Check its Setup and People.')
      else toast.success('New team created')
      return newId
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not duplicate the team')
      setDuplicating(false)
      return null
    }
  }

  return { linkBusy, duplicating, saveLink, toggleLink, duplicate }
}
