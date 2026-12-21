'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  TeamDataError,
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
  formatDate,
  roleLabel,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

function parseEmails(value: string) {
  return value
    .split(/[\s,;]+/)
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
    .filter((email, index, list) => list.indexOf(email) === index)
}

export default function TeamMembersPage() {
  const {
    cohort,
    cohortId,
    cohortLoading,
    cohortError,
    members,
    invitations,
    membersLoading,
    membersError,
    invitationsError,
    membersReady,
    invitationsReady,
    loadCohort,
    loadMembers,
  } = useTeamWorkspace()
  const [inviteEmails, setInviteEmails] = useState('')
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('evaluator')
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [query, setQuery] = useState('')
  const [inviteError, setInviteError] = useState<string | null>(null)

  useEffect(() => {
    if (cohort?.can_manage) void loadMembers()
  }, [cohort?.can_manage, loadMembers])

  const inviteMembers = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const emails = parseEmails(inviteEmails)
    if (emails.length === 0) {
      toast.error('Enter at least one valid email')
      return
    }

    setInviting(true)
    setInviteError(null)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails, role: inviteRole }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to send invitations')

      const results = Array.isArray(payload.results) ? payload.results : []
      const failed = results.filter((result: { status?: string }) => result.status === 'failed' || result.status === 'role_mismatch')
      toast.success(`${results.length - failed.length} invitation${results.length - failed.length === 1 ? '' : 's'} processed`)
      if (failed.length > 0) toast.error(`${failed.length} invitation${failed.length === 1 ? '' : 's'} need attention`)

      setInviteEmails('')
      await loadMembers(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send invitations'
      setInviteError(message)
      toast.error(message)
    } finally {
      setInviting(false)
    }
  }

  const filteredMembers = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return members
    return members.filter((member) => {
      const email = member.profiles?.email?.toLowerCase() ?? ''
      const name = member.profiles?.full_name?.toLowerCase() ?? ''
      const organization = member.profiles?.organization?.toLowerCase() ?? ''
      return email.includes(normalized) || name.includes(normalized) || organization.includes(normalized) || member.role.includes(normalized)
    })
  }, [members, query])

  const removeMember = async (memberId: string, name: string) => {
    if (!window.confirm(`Remove ${name} from this team?`)) return
    setRemovingId(memberId)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/members/${memberId}`, { method: 'DELETE' })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not remove this person')
      toast.success(`${name} removed`)
      await loadMembers(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove this person')
    } finally {
      setRemovingId(null)
    }
  }

  if (cohortLoading) return <TeamPageSkeleton label="Loading team people" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  const pending = invitations.filter((invite) => invite.status === 'pending')
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'
  const tableSkeleton = (label: string) => (
    <div role="status" aria-label={label} className="px-3">
      {Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-3.5 flex-1" /></div>)}
    </div>
  )

  return (
    <TeamDetailShell cohort={cohort} active="members">
      <section aria-label="Invite people" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-5">
        <form onSubmit={inviteMembers} aria-busy={inviting} className="flex min-w-0 flex-wrap items-end gap-3">
          <Field label="Invite by email" className="min-w-0 flex-[3_1_20rem] space-y-1.5" labelClassName="text-[0.8125rem] font-bold">
            {control => <Input {...control} value={inviteEmails} onChange={(event) => setInviteEmails(event.target.value)} placeholder="name@example.com, second@example.com" className="h-11" disabled={inviting} />}
          </Field>
          <Field label="Role here" className="space-y-1.5" labelClassName="text-[0.8125rem] font-bold">
            {control => <NativeSelect {...control} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)} disabled={inviting} className="font-semibold">
              <option value="evaluator">Judge</option>
              <option value="entrepreneur">Submitter</option>
            </NativeSelect>}
          </Field>
          <Button type="submit" className="h-11" disabled={inviting || parseEmails(inviteEmails).length === 0}>{inviting ? 'Sending' : 'Send invites'}</Button>
        </form>
        {inviteError ? <p role="alert" className="mt-3 text-sm font-semibold text-destructive">{inviteError}</p> : null}
      </section>

      <section aria-labelledby="team-members" className="space-y-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <h2 id="team-members" className="text-lg font-extrabold leading-6 tracking-[-0.01em]">Members {membersReady && !membersError ? <span className="font-bold text-muted-foreground">{members.length}</span> : null}</h2>
          {members.length > 6 ? (
            <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
              <Search aria-hidden="true" className="size-4" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search members" placeholder="Search members" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
            </div>
          ) : null}
        </div>
        {membersError ? <TeamDataError message={members.length ? `${membersError}. Previously loaded people may be out of date.` : membersError} onRetry={() => void loadMembers(true)} /> : null}
        {membersError && members.length === 0 ? null : (
          <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5" aria-busy={membersLoading}>
            {!membersReady ? tableSkeleton('Loading people') : filteredMembers.length === 0 ? (
              <p className="px-3 py-4 text-sm font-semibold text-muted-foreground">{query.trim() ? 'No members match this search.' : 'No members yet. Invite judges or submitters above.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-separate border-spacing-0">
                  <caption className="sr-only">Team members</caption>
                  <thead><tr><th scope="col" className={th}>Name</th><th scope="col" className={th}>Email</th><th scope="col" className={th}>Role here</th><th scope="col" className={th}>Joined</th><th scope="col" className={th}><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {filteredMembers.map((member, index) => {
                      const name = member.profiles?.full_name || member.profiles?.email || 'Team member'
                      const edge = index === filteredMembers.length - 1 ? '' : 'border-b border-border'
                      return (
                        <tr key={member.member_id}>
                          <th scope="row" className={`${td} ${edge} break-words text-left font-bold`}>{name}</th>
                          <td className={`${td} ${edge} break-words`}>{member.profiles?.email || 'Email unavailable'}</td>
                          <td className={`${td} ${edge}`}>{roleLabel(member.role)}</td>
                          <td className={`${td} ${edge} whitespace-nowrap`}>{formatDate(member.joined_at)}</td>
                          <td className={`${td} ${edge} text-right`}><Button type="button" variant="ghost" size="sm" className="h-9 font-bold" disabled={removingId === member.member_id} onClick={() => { void removeMember(member.member_id, name) }}>{removingId === member.member_id ? 'Removing' : 'Remove'}</Button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="team-waiting" className="space-y-3">
        <h2 id="team-waiting" className="text-lg font-extrabold leading-6 tracking-[-0.01em]">Waiting to join {invitationsReady && !invitationsError ? <span className="font-bold text-muted-foreground">{pending.length}</span> : null}</h2>
        {invitationsError ? <TeamDataError message={invitations.length ? `${invitationsError}. Previously loaded invitations may be out of date.` : invitationsError} onRetry={() => void loadMembers(true)} /> : null}
        {invitationsError && invitations.length === 0 ? null : (
          <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
            {!invitationsReady ? tableSkeleton('Loading invitations') : pending.length === 0 ? (
              <p className="px-3 py-4 text-sm font-semibold text-muted-foreground">No one is waiting to join.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] border-separate border-spacing-0">
                  <caption className="sr-only">Invitations waiting to be accepted</caption>
                  <thead><tr><th scope="col" className={th}>Email</th><th scope="col" className={th}>Role here</th><th scope="col" className={th}>Invited</th></tr></thead>
                  <tbody>
                    {pending.map((invite, index) => {
                      const edge = index === pending.length - 1 ? '' : 'border-b border-border'
                      return (
                        <tr key={invite.invitation_id}>
                          <th scope="row" className={`${td} ${edge} break-words text-left font-medium`}>{invite.email}</th>
                          <td className={`${td} ${edge}`}>{roleLabel(invite.invited_role)}</td>
                          <td className={`${td} ${edge} whitespace-nowrap`}>{formatDate(invite.created_at)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
      <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">Founders who send a deck by link are not members and need no account.</p>
    </TeamDetailShell>
  )
}
