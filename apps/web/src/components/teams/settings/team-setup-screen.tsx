'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Copy, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { authFetch } from '@/lib/api-client'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { useTeamSettings } from '@/lib/workspace/team-settings/client/use-team-settings'
import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'
import { teamProfilePayload } from '@/lib/workspace/team-settings/save-contracts'
import type { CohortDetail, Member } from '@/lib/workspace/team-workspace/contracts'
import { cn } from '@/lib/utils'

// Team Setup on one panel (owner-approved redesign, 21 December 2026): name,
// submit link, dates, tracks, who scores, template, and "next round". The
// settings controller keeps its saves; the submit link keeps its own endpoint.

type LinkSaved = { submit_token: string | null; tracks: string[] }
type WhoScores = 'ai' | 'human' | 'hybrid' | 'choice'
const WHO_SCORES: Array<{ value: WhoScores; label: string }> = [
  { value: 'ai', label: 'AI judges' }, { value: 'human', label: 'People' }, { value: 'hybrid', label: 'AI, then people' }, { value: 'choice', label: 'Submitter picks' },
]

function SetupRow({ title, description, children, last = false }: { title: string; description: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap gap-x-6 gap-y-3 py-5.5', !last && 'border-b border-border')}>
      <div className="min-w-[13.75rem] max-w-[18.75rem] flex-1">
        <h2 className="text-[0.9375rem] font-extrabold leading-5">{title}</h2>
        <p className="mt-1 text-[0.8125rem] font-semibold leading-[1.45] text-muted-foreground">{description}</p>
      </div>
      <div className="flex min-w-[min(22.5rem,100%)] flex-[3] flex-col gap-3">{children}</div>
    </div>
  )
}

export function TeamSetupPanel({ cohort, onCohortUpdate, onLinkSaved, loadMembers }: {
  cohort: CohortDetail
  onCohortUpdate: (cohort: TeamSettingsCohort) => void
  onLinkSaved: (saved: LinkSaved) => void
  /** Reads the team's people, for "Duplicate team". */
  loadMembers: () => Promise<Member[]>
}) {
  const router = useRouter()
  const controller = useTeamSettings({ cohort, onCohortUpdate, activeTab: 'workflow', hideTabs: true })
  const {
    loading, loadError, retryLoadSettings, teamName, setTeamName, savingName, saveName,
    evaluationModePolicy, setEvaluationModePolicy, lockedEvaluationMode, setLockedEvaluationMode,
    submissionOpensAt, setSubmissionOpensAt, submissionClosesAt, setSubmissionClosesAt,
    profiles, selectedProfileId, setSelectedProfileId, saving, savingProfile, saveWorkflow, saveTeamProfile,
  } = controller
  const [origin, setOrigin] = useState('')
  useEffect(() => { setOrigin(window.location.origin) }, [])
  const [tracks, setTracks] = useState((cohort.tracks ?? []).join(', '))
  const [linkBusy, setLinkBusy] = useState(false)
  const [savingAll, setSavingAll] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  // The template as it was loaded: saving it again would clear the team's own rubric changes.
  const loadedProfileId = useRef<string | null>(null)
  useEffect(() => { if (!loading && loadedProfileId.current === null) loadedProfileId.current = selectedProfileId }, [loading, selectedProfileId])

  const token = cohort.submit_token || null
  const url = token && origin ? `${origin}/submit/${token}` : ''
  const savedTracks = (cohort.tracks ?? []).join(', ')
  const whoScores: WhoScores = evaluationModePolicy === 'locked' ? lockedEvaluationMode : 'choice'
  const busy = savingAll || saving || savingProfile || savingName

  const saveLink = async (body: Record<string, unknown>, done: string | null) => {
    const response = await authFetch(`/api/cohorts/${cohort.cohort_id}/submit-link`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const payload = await response.json().catch(() => null) as (LinkSaved & { error?: string }) | null
    if (!response.ok || !payload) throw new Error(payload?.error || 'Failed to save the submit link')
    onLinkSaved({ submit_token: payload.submit_token, tracks: payload.tracks ?? [] })
    setTracks((payload.tracks ?? []).join(', '))
    if (done) toast.success(done)
  }
  const toggleLink = async (link: 'on' | 'off') => {
    setLinkBusy(true)
    try { await saveLink({ link }, link === 'on' ? 'Submit link turned on' : 'Submit link turned off') }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Failed to save the submit link') }
    finally { setLinkBusy(false) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('Submit link copied') }
    catch { toast.error('Copy failed. Select the link and copy it.') }
  }

  const saveAll = async () => {
    setSavingAll(true)
    try {
      if (teamName.trim() && teamName.trim() !== cohort.name.trim()) await saveName()
      if (tracks.trim() !== savedTracks) await saveLink({ tracks }, null)
      if (loadedProfileId.current !== null && selectedProfileId !== loadedProfileId.current) {
        await saveTeamProfile()
        loadedProfileId.current = selectedProfileId
      }
      await saveWorkflow()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the setup')
    } finally {
      setSavingAll(false)
    }
  }

  // Next round: a new team with this one's setup and people. Decks stay here.
  const duplicate = async () => {
    setDuplicating(true)
    try {
      const created = await authFetch('/api/cohorts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `${cohort.name} (next round)`, description: cohort.description ?? null, program_type: 'other',
          evaluation_mode_policy: evaluationModePolicy, locked_evaluation_mode: evaluationModePolicy === 'locked' ? lockedEvaluationMode : null }),
      })
      const payload = await created.json().catch(() => ({})) as { cohort?: { cohort_id?: string }; cohort_id?: string; error?: string }
      const newId = payload.cohort?.cohort_id || payload.cohort_id
      if (!created.ok || !newId) throw new Error(payload.error || 'Could not create the new team')
      const steps: Array<Promise<Response>> = []
      const json = (body: unknown, method: 'PUT' | 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (selectedProfileId !== SYSTEM_PROFILE_ID) steps.push(authFetch(`/api/cohorts/${newId}/settings`, json(teamProfilePayload(selectedProfileId), 'PUT')))
      if ((cohort.tracks ?? []).length) steps.push(authFetch(`/api/cohorts/${newId}/submit-link`, json({ tracks: cohort.tracks }, 'PUT')))
      const people = await loadMembers().catch(() => [] as Member[])
      for (const role of ['evaluator', 'entrepreneur'] as const) {
        const emails = people.filter(member => member.role === role).map(member => member.profiles?.email).filter((email): email is string => Boolean(email))
        if (emails.length) steps.push(authFetch(`/api/cohorts/${newId}/invitations`, json({ emails, role }, 'POST')))
      }
      const results = await Promise.allSettled(steps)
      const failed = results.filter(result => result.status === 'rejected' || !result.value.ok).length
      if (failed) toast.warning('The new team was created, but some of its setup or people could not be copied. Check its Setup and People.')
      else toast.success('New team created')
      router.push(`/user/teams/${newId}/settings`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not duplicate the team')
      setDuplicating(false)
    }
  }

  if (loading) {
    return (
      <div role="status" aria-label="Loading team setup" className="rounded-[var(--radius-panel)] border border-border bg-card px-7 py-2">
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex flex-wrap gap-6 border-b border-border py-6 last:border-b-0"><div className="w-56 space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-44" /></div><Skeleton className="h-11 min-w-56 flex-1" /></div>)}
      </div>
    )
  }
  if (loadError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-5">
        <div><p className="text-sm font-bold">Could not load the team setup</p><p className="mt-0.5 text-[0.8125rem] font-semibold text-muted-foreground">{loadError}</p></div>
        <Button type="button" variant="outline" className="h-10 font-bold" onClick={retryLoadSettings}>Try again</Button>
      </div>
    )
  }

  return (
    <>
      <section aria-label="Team setup" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-1">
        <SetupRow title="Name" description="Founders see this on the submit page.">
          <Field label="Team name" required labelClassName="text-[0.8125rem] font-bold" className="space-y-1.5">
            {control => <Input {...control} value={teamName} maxLength={200} onChange={event => setTeamName(event.target.value)} disabled={busy} className="h-11" />}
          </Field>
        </SetupRow>

        <SetupRow title="Submit link" description="Founders upload one PDF. No account needed.">
          {token ? (
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <Field label="Link founders use" labelClassName="text-[0.8125rem] font-bold" className="min-w-[min(17.5rem,100%)] flex-1 space-y-1.5">
                {control => <Input {...control} readOnly value={url} onFocus={event => event.currentTarget.select()} className="h-11 font-semibold" />}
              </Field>
              <Button type="button" variant="outline" className="h-11 font-bold" onClick={() => { void copy() }} disabled={!url}><Copy className="size-4" />Copy</Button>
              <Button type="button" variant="outline" className="h-11 font-bold" disabled={linkBusy} onClick={() => { void toggleLink('off') }}>Turn off</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" className="h-11" disabled={linkBusy} onClick={() => { void toggleLink('on') }}>Turn on the submit link</Button>
              <span className="text-[0.8125rem] font-semibold text-muted-foreground">The link is off. Founders cannot send decks.</span>
            </div>
          )}
        </SetupRow>

        <SetupRow title="Dates" description="Leave a date empty for no limit.">
          <div className="flex min-w-0 flex-wrap gap-3">
            <Field id="submissionOpensAt" label="Opens" labelClassName="text-[0.8125rem] font-bold" className="min-w-[min(13rem,100%)] flex-1 space-y-1.5">
              {control => <Input {...control} type="datetime-local" value={submissionOpensAt} onChange={event => setSubmissionOpensAt(event.target.value)} className="h-11" />}
            </Field>
            <Field id="submissionClosesAt" label="Closes" labelClassName="text-[0.8125rem] font-bold" className="min-w-[min(13rem,100%)] flex-1 space-y-1.5">
              {control => <Input {...control} type="datetime-local" value={submissionClosesAt} onChange={event => setSubmissionClosesAt(event.target.value)} className="h-11" />}
            </Field>
          </div>
        </SetupRow>

        <SetupRow title="Tracks" description="Founders pick one when they submit. Optional.">
          <Field label="Tracks, separated by commas" labelClassName="text-[0.8125rem] font-bold" className="space-y-1.5">
            {control => <Input {...control} value={tracks} onChange={event => setTracks(event.target.value)} placeholder="Health, Climate" className="h-11" />}
          </Field>
        </SetupRow>

        <SetupRow title="Who scores" description="AI judges score in about a minute.">
          <div role="group" aria-label="Who scores" className="inline-flex max-w-full flex-wrap gap-1 self-start rounded-[0.875rem] bg-muted p-1">
            {WHO_SCORES.map(option => (
              <button key={option.value} type="button" aria-pressed={whoScores === option.value}
                onClick={() => { if (option.value === 'choice') setEvaluationModePolicy('entrepreneur_choice'); else { setEvaluationModePolicy('locked'); setLockedEvaluationMode(option.value) } }}
                className={cn('h-10 rounded-[0.625rem] px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', whoScores === option.value ? 'bg-foreground text-background' : 'text-foreground hover:bg-card')}>
                {option.label}
              </button>
            ))}
          </div>
        </SetupRow>

        <SetupRow title="Template" description="The scoring parts and judges every deck gets.">
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <Field label="Template" labelClassName="text-[0.8125rem] font-bold" className="min-w-[min(15rem,100%)] flex-1 space-y-1.5">
              {control => <NativeSelect {...control} value={selectedProfileId} onChange={event => setSelectedProfileId(event.target.value)} className="font-semibold">
                {profiles.map(profile => <option key={profile.profile_id} value={profile.profile_id}>{profile.name}</option>)}
              </NativeSelect>}
            </Field>
            <Button asChild variant="outline" className="h-11 font-bold"><Link href="/user/evaluation-profiles">Open templates</Link></Button>
          </div>
          {loadedProfileId.current !== null && selectedProfileId !== loadedProfileId.current ? <p className="text-[0.8125rem] font-semibold text-muted-foreground">Changing the template applies to decks scored from now on. Decks already scored keep their scores.</p> : null}
        </SetupRow>

        <SetupRow title="Next round" description="Makes a new team with the same setup and people. Decks stay here." last>
          <div><Button type="button" variant="outline" className="h-11 font-bold" disabled={duplicating} onClick={() => { void duplicate() }}>{duplicating ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}{duplicating ? 'Creating the new team' : 'Duplicate team'}</Button></div>
        </SetupRow>
      </section>

      <div className="flex min-w-0 flex-wrap items-center justify-end gap-3.5">
        <span className="text-[0.8125rem] font-semibold text-muted-foreground">Only managers can change setup</span>
        <Button type="button" className="h-10" disabled={busy || !teamName.trim()} onClick={() => { void saveAll() }}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}Save changes</Button>
      </div>
    </>
  )
}
