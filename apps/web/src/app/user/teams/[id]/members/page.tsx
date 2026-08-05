'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  EmptyState,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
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
    loadCohort,
    loadMembers,
  } = useTeamWorkspace()
  const [inviteEmails, setInviteEmails] = useState('')
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('entrepreneur')
  const [inviting, setInviting] = useState(false)
  const [query, setQuery] = useState('')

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
      toast.error(error instanceof Error ? error.message : 'Failed to send invitations')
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
      {membersLoading && members.length === 0 ? <EmptyState message="Loading people..." /> : null}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="People" value={summary.total} detail="Active team roster" tone="accent" />
        <MetricTile label="Submitters" value={summary.entrepreneurs} detail="Submission owners" />
        <MetricTile label="Evaluators" value={summary.evaluators} detail="Assigned reviewers" />
        <MetricTile label="Pending invites" value={summary.pendingInvites} detail="Awaiting signup" />
      </section>

      <Panel title="Invite people" description="Add submitters or evaluators by email. Multiple emails are supported.">
        <form onSubmit={inviteMembers} className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_auto]">
          <Textarea
            value={inviteEmails}
            onChange={(event) => setInviteEmails(event.target.value)}
            placeholder="email@example.com, second@example.com"
            className="min-h-[44px] rounded-[18px] bg-white py-3 text-sm font-semibold"
            disabled={inviting}
            required
          />
          <select
            value={inviteRole}
            onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)}
            className="h-11 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
            disabled={inviting}
          >
            <option value="entrepreneur">Submitter</option>
            <option value="evaluator">Evaluator</option>
          </select>
          <Button type="submit" className="w-full lg:w-auto" disabled={inviting || parseEmails(inviteEmails).length === 0}>
            {inviting ? 'Sending...' : 'Send invite'}
          </Button>
        </form>
      </Panel>

      <Panel
        title="Member list"
        description={`${filteredMembers.length} visible member${filteredMembers.length === 1 ? '' : 's'}`}
        actions={
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search members"
              className="h-11 w-full rounded-full pl-10 font-semibold sm:w-[220px]"
            />
          </div>
        }
      >
        {filteredMembers.length === 0 ? (
          <EmptyState message="No members match this view." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredMembers.map((member) => (
              <article key={member.member_id} className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-black">
                      {member.profiles?.full_name || member.profiles?.email || 'Team member'}
                    </h3>
                    {member.profiles?.full_name ? (
                      <p className="mt-1 truncate text-xs font-semibold text-[#454745]">
                        {member.profiles?.email || 'Email unavailable'}
                      </p>
                    ) : null}
                  </div>
                  <StatePill tone={member.role === 'evaluator' ? 'neutral' : 'good'}>{roleLabel(member.role)}</StatePill>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-semibold text-[#454745]">
                  <div>
                    <div className="font-black uppercase tracking-wide">Organization</div>
                    <div className="mt-1 text-[#0e0f0c]">{member.profiles?.organization || 'Not provided'}</div>
                  </div>
                  <div>
                    <div className="font-black uppercase tracking-wide">Joined</div>
                    <div className="mt-1 text-[#0e0f0c]">{formatDate(member.joined_at)}</div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Pending invitations">
        {invitations.length === 0 ? (
          <EmptyState message="No pending invitations." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {invitations.map((invite) => (
              <article key={invite.invitation_id} className="rounded-[18px] bg-[#fbfcf8] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-black">{invite.email}</h3>
                    <p className="mt-1 text-xs font-semibold text-[#454745]">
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
