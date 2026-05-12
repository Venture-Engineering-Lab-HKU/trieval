'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageLoader } from '@/components/page-loader'
import { TeamManagementEmptyState, TeamRoleBadge } from '@/components/team-management'

type Member = {
  member_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  account_role?: string | null
  role_mismatch?: boolean
  profiles: {
    email?: string | null
    full_name?: string | null
    organization?: string | null
  } | null
}

export function TeamMembersPanel({
  cohortId,
  onCountChange,
}: {
  cohortId: string
  onCountChange?: (count: number) => void
}) {
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | 'entrepreneur' | 'evaluator'>('all')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('entrepreneur')
  const [inviting, setInviting] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/members`)
      if (!res.ok) throw new Error('Failed to load members')
      const payload = await res.json()
      const nextMembers = payload.members ?? []
      setMembers(nextMembers)
      onCountChange?.(nextMembers.length)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to load team members')
    } finally {
      setLoading(false)
    }
  }, [cohortId, onCountChange])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return members.filter((member) => {
      const matchRole = roleFilter === 'all' || member.role === roleFilter
      const name = member.profiles?.full_name?.toLowerCase() ?? ''
      const email = member.profiles?.email?.toLowerCase() ?? ''
      const matchQuery = !q || name.includes(q) || email.includes(q)
      return matchRole && matchQuery
    })
  }, [members, query, roleFilter])

  const inviteMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!inviteEmail.trim()) return

    setInviting(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to invite member')

      const result = payload.results?.[0]
      if (result?.status === 'joined') {
        toast.success('Existing user added to team')
        await load()
      } else if (result?.status === 'role_mismatch') {
        toast.error(result.error || 'Existing account does not have that role')
      } else {
        toast.success(result?.signup_url ? `Invite created: ${result.signup_url}` : 'Invite created')
      }
      setInviteEmail('')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to invite member')
    } finally {
      setInviting(false)
    }
  }

  const removeMember = async (member: Member) => {
    setRemovingId(member.member_id)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/members/${member.member_id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to remove member')
      }
      const nextMembers = members.filter((item) => item.member_id !== member.member_id)
      setMembers(nextMembers)
      onCountChange?.(nextMembers.length)
      toast.success('Member removed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove member')
    } finally {
      setRemovingId(null)
    }
  }

  if (loading) return <PageLoader label="Loading members" />

  return (
    <div className="space-y-5">
      <form
        onSubmit={inviteMember}
        className="grid gap-3 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 lg:grid-cols-[minmax(0,1fr)_180px_auto]"
      >
        <Input
          value={inviteEmail}
          onChange={(event) => setInviteEmail(event.target.value)}
          type="email"
          placeholder="Invite by email"
          className="h-11 rounded-full font-semibold"
          required
        />
        <select
          value={inviteRole}
          onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)}
          className="h-11 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
        >
          <option value="entrepreneur">Entrepreneur</option>
          <option value="evaluator">Evaluator</option>
        </select>
        <Button type="submit" disabled={inviting} className="h-11 rounded-full font-black">
          {inviting ? 'Inviting...' : 'Invite member'}
        </Button>
      </form>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name or email…"
              className="h-10 rounded-full pl-10 font-semibold"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
            className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
          >
            <option value="all">All roles</option>
            <option value="entrepreneur">Entrepreneurs</option>
            <option value="evaluator">Evaluators</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <TeamManagementEmptyState
            title={members.length === 0 ? 'No members yet' : 'No matching members'}
            description={
              members.length === 0
                ? 'No members have been added to this team yet.'
                : 'Try a different search term or role filter.'
            }
          />
        ) : (
          filtered.map((member) => (
            <div
              key={member.member_id}
              className="grid items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 md:grid-cols-[minmax(0,1fr)_140px_160px_auto]"
            >
              <div className="min-w-0">
                <div className="truncate font-black">
                  {member.profiles?.full_name || member.profiles?.email || member.user_id}
                </div>
                {member.profiles?.email && member.profiles?.full_name ? (
                  <div className="mt-0.5 truncate text-xs font-semibold text-[#454745]">
                    {member.profiles.email}
                  </div>
                ) : null}
                {member.profiles?.organization ? (
                  <div className="mt-0.5 text-xs font-semibold text-[#454745]">
                    {member.profiles.organization}
                  </div>
                ) : null}
              </div>
              <div className="space-y-1">
                <TeamRoleBadge role={member.role} />
                {member.role_mismatch ? (
                  <div className="text-xs font-bold text-[#8a1f1f]">
                    Account role: {member.account_role || 'unknown'}
                  </div>
                ) : null}
              </div>
              <div className="text-xs font-bold text-[#454745]">
                Joined {new Date(member.joined_at).toLocaleDateString()}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void removeMember(member)}
                disabled={removingId === member.member_id}
                className="rounded-full font-black"
              >
                {removingId === member.member_id ? 'Removing...' : 'Remove'}
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
