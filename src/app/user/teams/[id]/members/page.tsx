'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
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
  TeamNotFound,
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
  const { cohort, cohortId, cohortLoading, members, invitations, membersLoading, loadMembers } = useTeamWorkspace()
  const [inviteEmails, setInviteEmails] = useState('')
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('entrepreneur')
  const [inviting, setInviting] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    void loadMembers()
  }, [loadMembers])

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

  if (cohortLoading) return <PageLoader label="Loading people" />
  if (!cohort) return <TeamNotFound />

  return (
    <TeamDetailShell cohort={cohort} active="members">
      <SectionHeader title="People" description="Entrepreneurs and evaluators assigned to this team." />
      {membersLoading && members.length === 0 ? <EmptyState message="Loading people..." /> : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="People" value={summary.total} detail="Active team roster" tone="accent" />
        <MetricTile label="Entrepreneurs" value={summary.entrepreneurs} detail="Submission owners" />
        <MetricTile label="Evaluators" value={summary.evaluators} detail="Assigned reviewers" />
        <MetricTile label="Pending invites" value={summary.pendingInvites} detail="Awaiting signup" />
      </section>

      <Panel title="Invite people" description="Add entrepreneurs or evaluators by email. Multiple emails are supported.">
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
            <option value="entrepreneur">Entrepreneur</option>
            <option value="evaluator">Evaluator</option>
          </select>
          <Button type="submit" disabled={inviting || parseEmails(inviteEmails).length === 0}>
            {inviting ? 'Sending...' : 'Send invite'}
          </Button>
        </form>
      </Panel>

      <Panel
        title="Member list"
        description={`${filteredMembers.length} visible member${filteredMembers.length === 1 ? '' : 's'}`}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search members"
              className="h-10 rounded-full pl-10 font-semibold"
            />
          </div>
        }
      >
        {filteredMembers.length === 0 ? (
          <EmptyState message="No members match this view." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-[11px] font-black uppercase text-[#454745]">
                  <th className="px-3 py-1">Email</th>
                  <th className="px-3 py-1">Role</th>
                  <th className="px-3 py-1">Organization</th>
                  <th className="px-3 py-1">Joined</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member) => (
                  <tr key={member.member_id} className="bg-[#fbfcf8] text-sm font-bold">
                    <td className="rounded-l-[16px] px-3 py-3 font-black">{member.profiles?.email || 'Email unavailable'}</td>
                    <td className="px-3 py-3">
                      <StatePill tone={member.role === 'evaluator' ? 'neutral' : 'good'}>{roleLabel(member.role)}</StatePill>
                    </td>
                    <td className="px-3 py-3">{member.profiles?.organization || '-'}</td>
                    <td className="rounded-r-[16px] px-3 py-3">{formatDate(member.joined_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Pending invitations">
        {invitations.length === 0 ? (
          <EmptyState message="No pending invitations." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-[11px] font-black uppercase text-[#454745]">
                  <th className="px-3 py-1">Email</th>
                  <th className="px-3 py-1">Role</th>
                  <th className="px-3 py-1">Status</th>
                  <th className="px-3 py-1">Created</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invite) => (
                  <tr key={invite.invitation_id} className="bg-[#fbfcf8] text-sm font-bold">
                    <td className="rounded-l-[16px] px-3 py-3 font-black">{invite.email}</td>
                    <td className="px-3 py-3">{roleLabel(invite.invited_role)}</td>
                    <td className="px-3 py-3">
                      <StatePill tone={invite.status === 'pending' ? 'warn' : invite.status === 'accepted' ? 'good' : 'neutral'}>
                        {invite.status}
                      </StatePill>
                    </td>
                    <td className="rounded-r-[16px] px-3 py-3">{formatDate(invite.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}
