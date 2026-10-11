'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { ContentState } from '@/components/layout/content-state'
import {
  EmptyState,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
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
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('entrepreneur')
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

  const summary = useMemo(() => {
    const entrepreneurs = members.filter((member) => member.role === 'entrepreneur').length
    const evaluators = members.filter((member) => member.role === 'evaluator').length
    const pendingInvites = invitations.filter((invite) => invite.status === 'pending').length
    return { total: members.length, entrepreneurs, evaluators, pendingInvites }
  }, [invitations, members])

  if (cohortLoading) return <TeamPageSkeleton label="Loading team people" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  return (
    <TeamDetailShell cohort={cohort} active="members">
      <SectionHeader title="People" description="Submitters and evaluators assigned to this team." />
      {membersLoading && membersReady ? <ContentState kind="loading" description="Refreshing people and invitations…" /> : null}

      {membersReady && !membersError ? <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="People" value={summary.total} detail="Active team roster" tone="accent" />
        <MetricTile label="Submitters" value={summary.entrepreneurs} detail="Submission owners" />
        <MetricTile label="Evaluators" value={summary.evaluators} detail="Assigned reviewers" />
        <MetricTile label="Pending invites" value={invitationsReady && !invitationsError ? summary.pendingInvites : '—'} detail="Awaiting signup" />
      </section> : null}

      <Panel title="Invite people" description="Add submitters or evaluators by email. Multiple emails are supported.">
        <form onSubmit={inviteMembers} aria-busy={inviting} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_180px_auto] lg:items-start">
          <Field label="Email addresses" required hint="Separate multiple emails with spaces, commas or semicolons.">
            {control => <Textarea {...control}
              value={inviteEmails}
              onChange={(event) => setInviteEmails(event.target.value)}
              placeholder="email@example.com, second@example.com"
              className="min-h-11"
              disabled={inviting}
            />}
          </Field>
          <Field label="Team role">
            {control => <NativeSelect {...control}
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)}
              disabled={inviting}
            >
              <option value="entrepreneur">Submitter</option>
              <option value="evaluator">Evaluator</option>
            </NativeSelect>}
          </Field>
          <Button type="submit" className="min-h-11 w-full lg:mt-7 lg:w-auto" disabled={inviting || parseEmails(inviteEmails).length === 0}>
            {inviting ? 'Sending...' : 'Send invite'}
          </Button>
        </form>
        {inviteError ? <ContentState kind="error" description={inviteError} className="mt-4" /> : null}
      </Panel>

      <Panel
        title="Member list"
        description={membersReady ? `${filteredMembers.length} visible member${filteredMembers.length === 1 ? '' : 's'}` : 'Team roster'}
        actions={
          <Field label="Search members">
            {control => <div className="relative w-full sm:w-auto">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input {...control}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search members"
                className="h-11 w-full pl-10 sm:w-[220px]"
              />
            </div>}
          </Field>
        }
      >
        {membersError ? <TeamDataError message={members.length ? `${membersError}. Previously loaded people may be out of date.` : membersError} onRetry={() => void loadMembers(true)} /> : null}
        {membersError && members.length === 0 ? null : !membersReady ? (
          <ContentState kind="loading" description="Loading people…" />
        ) : filteredMembers.length === 0 ? (
          <ContentState kind={query.trim() ? 'no-matches' : 'empty'} description={query.trim() ? 'No members match this search.' : 'No members yet. Invite submitters or evaluators to this team.'} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredMembers.map((member) => (
              <article key={member.member_id} className="rounded-[var(--radius)] bg-muted/40 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="break-words text-sm font-semibold">
                      {member.profiles?.full_name || member.profiles?.email || 'Team member'}
                    </h4>
                    {member.profiles?.full_name ? (
                      <p className="mt-1 break-words text-xs font-semibold text-muted-foreground">
                        {member.profiles?.email || 'Email unavailable'}
                      </p>
                    ) : null}
                  </div>
                  <StatePill tone={member.role === 'evaluator' ? 'neutral' : 'good'}>{roleLabel(member.role)}</StatePill>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-semibold text-muted-foreground">
                  <div>
                    <div className="font-semibold uppercase tracking-wide">Organization</div>
                    <div className="mt-1 text-foreground">{member.profiles?.organization || 'Not provided'}</div>
                  </div>
                  <div>
                    <div className="font-semibold uppercase tracking-wide">Joined</div>
                    <div className="mt-1 text-foreground">{formatDate(member.joined_at)}</div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Pending invitations">
        {invitationsError ? <TeamDataError message={invitations.length ? `${invitationsError}. Previously loaded invitations may be out of date.` : invitationsError} onRetry={() => void loadMembers(true)} /> : null}
        {invitationsError && invitations.length === 0 ? null : !invitationsReady ? <ContentState kind="loading" description="Loading invitations…" /> : invitations.length === 0 ? (
          <EmptyState message="No pending invitations." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {invitations.map((invite) => (
              <article key={invite.invitation_id} className="rounded-[var(--radius)] bg-muted/40 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="break-words text-sm font-semibold">{invite.email}</h4>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">
                      {roleLabel(invite.invited_role)} · Invited {formatDate(invite.created_at)}
                    </p>
                  </div>
                  <StatePill tone={invite.status === 'pending' ? 'warn' : invite.status === 'accepted' ? 'good' : 'neutral'}>
                    {invite.status}
                  </StatePill>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}
