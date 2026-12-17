'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authFetch } from '@/lib/api-client'
import type { CohortDetail } from '@/lib/workspace/team-workspace/contracts'
import { Panel } from './team-workspace-ui'

// The founder submit link of a team: managers turn it on, copy it, set the
// tracks founders pick from, or turn it off. Founders need no account.

type Saved = { submit_token: string | null; tracks: string[] }

export function submitLinkUrl(token: string, origin: string) {
  return `${origin.replace(/\/$/, '')}/submit/${token}`
}

function deadlineText(closesAt?: string | null) {
  if (!closesAt) return null
  const date = new Date(closesAt)
  return `${date.getTime() <= Date.now() ? 'Closed' : 'Closes'} ${date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
}

export function TeamSubmitLink({ cohort, origin, onSaved }: {
  cohort: CohortDetail
  origin: string
  onSaved: (saved: Saved) => void
}) {
  const [busy, setBusy] = useState(false)
  const [tracks, setTracks] = useState((cohort.tracks ?? []).join(', '))
  const token = cohort.submit_token || null
  const url = token ? submitLinkUrl(token, origin) : null
  const deadline = deadlineText(cohort.submission_closes_at)

  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true)
    try {
      const response = await authFetch(`/api/cohorts/${cohort.cohort_id}/submit-link`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const payload = await response.json().catch(() => null) as (Saved & { error?: string }) | null
      if (!response.ok || !payload) throw new Error(payload?.error || 'Failed to save the submit link')
      onSaved({ submit_token: payload.submit_token, tracks: payload.tracks ?? [] })
      setTracks((payload.tracks ?? []).join(', '))
      toast.success(done)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save the submit link')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied')
    } catch {
      toast.error('Copy failed. Select the link and copy it.')
    }
  }

  return (
    <Panel
      title="Founder submit link"
      description={url ? 'Founders upload one PDF here. No account needed. Scoring starts at once.' : 'Turn on a public link where founders upload their deck.'}
    >
      {url ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input readOnly value={url} aria-label="Founder submit link" className="min-w-0 flex-1 font-semibold" onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" onClick={() => void copy()}><Copy className="size-4" />Copy</Button>
            <Button asChild variant="outline"><Link href={`/submit/${token}`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Open</Link></Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
            <span>{deadline ?? 'No deadline yet'} · <Link className="underline underline-offset-2" href={`/user/teams/${cohort.cohort_id}/settings`}>Set dates in Setup</Link></span>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void save({ link: 'off' }, 'Submit link turned off')}>Turn off link</Button>
          </div>
        </div>
      ) : (
        <Button type="button" disabled={busy} onClick={() => void save({ link: 'on' }, 'Submit link created')}>Create submit link</Button>
      )}
      <form
        className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4"
        onSubmit={(event) => { event.preventDefault(); void save({ tracks }, 'Tracks saved') }}
      >
        <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold text-muted-foreground">
          Tracks founders pick from (comma separated, optional)
          <Input value={tracks} onChange={(event) => setTracks(event.target.value)} placeholder="e.g. Health, Climate, Fintech" />
        </label>
        <Button type="submit" variant="outline" disabled={busy}>Save tracks</Button>
      </form>
    </Panel>
  )
}
