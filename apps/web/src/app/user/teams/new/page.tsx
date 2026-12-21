'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useAuth } from '@/components/layout/auth-provider'
import { PageFrame } from '@/components/layout/page-frame'
import { ModeSwitch, type EvaluationMode } from '@/components/submissions/new-submission-parts'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { authFetch } from '@/lib/api-client'

// New team (owner-approved redesign, 21 December 2026): a name, an optional
// closing date and who scores. Whoever creates it manages it; everything can
// be changed later in the team's Setup.
export default function NewTeamPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [name, setName] = useState('')
  const [closes, setCloses] = useState('')
  const [mode, setMode] = useState<EvaluationMode>('ai')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!authLoading && !user) router.replace('/auth/login')
  }, [authLoading, router, user])

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || creating) return
    setCreating(true)
    setError(null)
    try {
      const response = await authFetch('/api/cohorts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(), program_type: 'other', evaluation_mode_policy: 'locked', locked_evaluation_mode: mode,
          // The team closes at the end of the chosen day, in the manager's own time zone.
          submission_closes_at: closes ? new Date(`${closes}T23:59:00`).toISOString() : null,
        }),
      })
      const payload = await response.json().catch(() => ({})) as { cohort?: { cohort_id?: string }; cohort_id?: string; error?: string }
      const id = payload.cohort?.cohort_id || payload.cohort_id
      if (!response.ok) throw new Error(payload.error || 'Could not create the team')
      toast.success('Team created')
      router.push(id ? `/user/teams/${id}/settings` : '/user/teams')
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Could not create the team'
      setError(message)
      toast.error(message)
      setCreating(false)
    }
  }

  if (!authLoading && !user) return null
  const row = 'flex min-w-0 flex-wrap gap-x-6 gap-y-3 py-5.5'
  const side = 'min-w-[13.75rem] max-w-[18.75rem] flex-1'
  const control = 'flex min-w-[min(22.5rem,100%)] flex-[3] flex-col gap-3'

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header>
        <Link href="/user/teams" className="mb-2.5 inline-flex items-center text-[0.8125rem] font-semibold leading-none text-muted-foreground hover:text-foreground">Teams</Link>
        <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">New team</h1>
        <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">You become its manager. You can change all of this later in Setup.</p>
      </header>
      <form onSubmit={create} aria-busy={creating} className="flex max-w-[47.5rem] flex-col gap-5">
        <section aria-label="Team details" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-1">
          <div className={`${row} border-b border-border`}>
            <div className={side}><h2 className="text-[0.9375rem] font-extrabold leading-5">Name</h2><p className="mt-1 text-[0.8125rem] font-semibold leading-[1.45] text-muted-foreground">Founders see this on the submit page.</p></div>
            <div className={control}>
              <Field label="Team name" required error={error} labelClassName="text-[0.8125rem] font-bold" className="space-y-1.5">
                {props => <Input {...props} value={name} maxLength={200} onChange={event => setName(event.target.value)} placeholder="Spring pitch night 2027" disabled={creating} className="h-11" />}
              </Field>
            </div>
          </div>
          <div className={`${row} border-b border-border`}>
            <div className={side}><h2 className="text-[0.9375rem] font-extrabold leading-5">Closing date</h2><p className="mt-1 text-[0.8125rem] font-semibold leading-[1.45] text-muted-foreground">Optional. Founders can replace their deck until then.</p></div>
            <div className={control}>
              <Field label="Closes" labelClassName="text-[0.8125rem] font-bold" className="max-w-56 space-y-1.5">
                {props => <Input {...props} type="date" value={closes} onChange={event => setCloses(event.target.value)} disabled={creating} className="h-11" />}
              </Field>
            </div>
          </div>
          <div className={row}>
            <div className={side}><h2 className="text-[0.9375rem] font-extrabold leading-5">Who scores</h2><p className="mt-1 text-[0.8125rem] font-semibold leading-[1.45] text-muted-foreground">You can invite people as judges after this step.</p></div>
            <div className={control}><ModeSwitch value={mode} onChange={setMode} /></div>
          </div>
        </section>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" className="h-11 font-bold"><Link href="/user/teams">Cancel</Link></Button>
          <Button type="submit" className="h-11" disabled={creating || !name.trim()}>{creating ? 'Creating' : 'Create team'}</Button>
        </div>
      </form>
    </PageFrame>
  )
}
