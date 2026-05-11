'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  TeamManagementEmptyState,
  TeamManagementHero,
  TeamManagementSection,
  TeamManagementShell,
  TeamManagementStats,
  TeamRoleBadge,
} from '@/components/team-management'

interface Member {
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
    expertise?: string | null
  } | null
}

interface CohortInfo {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

async function fetchMyCohorts(): Promise<CohortInfo[]> {
  const res = await authFetch('/api/cohorts')
  if (!res.ok) return []
  const payload = await res.json()
  return payload.cohorts ?? payload.data ?? []
}

export default function TeamAdminMembersPage() {
  const [cohorts, setCohorts] = useState<CohortInfo[]>([])
  const [cohort, setCohort] = useState<CohortInfo | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | 'entrepreneur' | 'evaluator'>('all')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'entrepreneur' | 'evaluator'>('entrepreneur')
  const [inviting, setInviting] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamDescription, setNewTeamDescription] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)
  const selectedCohortId = cohort?.cohort_id ?? null

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await fetchMyCohorts()
      setCohorts(list)
      const nextCohort = selectedCohortId
        ? list.find((item) => item.cohort_id === selectedCohortId) ?? list[0] ?? null
        : list[0] ?? null
      setCohort(nextCohort)

      if (nextCohort) {
        const res = await authFetch(`/api/cohorts/${nextCohort.cohort_id}/members`)
        if (!res.ok) throw new Error('Failed to load members')
        const payload = await res.json()
        setMembers(payload.members ?? [])
      } else {
        setMembers([])
      }
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team members')
    } finally {
      setLoading(false)
    }
  }, [selectedCohortId])

  useEffect(() => {
    void load()
  }, [load])

  const selectCohort = async (cohortId: string) => {
    const nextCohort = cohorts.find((item) => item.cohort_id === cohortId) ?? null
    setCohort(nextCohort)
    setMembers([])
    if (!nextCohort) return

    setLoading(true)
    try {
      const res = await authFetch(`/api/cohorts/${nextCohort.cohort_id}/members`)
      if (!res.ok) throw new Error('Failed to load members')
      const payload = await res.json()
      setMembers(payload.members ?? [])
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team members')
    } finally {
      setLoading(false)
    }
  }

  const createTeam = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!newTeamName.trim()) return

    setCreatingTeam(true)
    try {
      const res = await authFetch('/api/cohorts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTeamName.trim(),
          description: newTeamDescription.trim() || null,
          program_type: 'other',
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to create team')
      const created = payload.cohort as CohortInfo
      setNewTeamName('')
      setNewTeamDescription('')
      toast.success('Team created')
      const list = await fetchMyCohorts()
      setCohorts(list)
      const nextCohort = list.find((item) => item.cohort_id === created?.cohort_id) ?? created
      setCohort(nextCohort)
      setMembers([])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create team')
    } finally {
      setCreatingTeam(false)
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return members.filter((m) => {
      const matchRole = roleFilter === 'all' || m.role === roleFilter
      const name = m.profiles?.full_name?.toLowerCase() ?? ''
      const email = m.profiles?.email?.toLowerCase() ?? ''
      const matchQuery = !q || name.includes(q) || email.includes(q)
      return matchRole && matchQuery
    })
  }, [members, query, roleFilter])

  const entrepreneurs = members.filter((m) => m.role === 'entrepreneur').length
  const evaluators = members.filter((m) => m.role === 'evaluator').length

  const inviteMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!cohort || !inviteEmail.trim()) return

    setInviting(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/invitations`, {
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
    if (!cohort) return
    setRemovingId(member.member_id)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/members/${member.member_id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to remove member')
      }
      toast.success('Member removed')
      setMembers((current) => current.filter((item) => item.member_id !== member.member_id))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove member')
    } finally {
      setRemovingId(null)
    }
  }

  if (loading) return <PageLoader label="Loading members" />

  return (
    <TeamManagementShell>
      <TeamManagementHero
        eyebrow="Program Lead"
        title="My teams"
        description={cohort ? cohort.name : 'Create a team to start inviting entrepreneurs and evaluators.'}
        actions={
          cohorts.length > 0 ? (
            <select
              value={cohort?.cohort_id ?? ''}
              onChange={(event) => void selectCohort(event.target.value)}
              className="h-11 min-w-64 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
              aria-label="Select managed team"
            >
              {cohorts.map((item) => (
                <option key={item.cohort_id} value={item.cohort_id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : null
        }
      >
        <TeamManagementStats
          items={[
            { label: 'Managed teams', value: cohorts.length },
            { label: 'Total members', value: members.length },
            { label: 'Entrepreneurs', value: entrepreneurs },
            { label: 'Evaluators', value: evaluators },
          ]}
          columnsClassName="sm:grid-cols-4"
        />
      </TeamManagementHero>

      <TeamManagementSection title="Create team" description="Set up a scoped workspace before inviting members or collecting submissions.">
        <form onSubmit={createTeam} className="grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_auto]">
          <Input
            value={newTeamName}
            onChange={(event) => setNewTeamName(event.target.value)}
            placeholder="Team name"
            className="h-11 rounded-full font-semibold"
            required
          />
          <Input
            value={newTeamDescription}
            onChange={(event) => setNewTeamDescription(event.target.value)}
            placeholder="Description optional"
            className="h-11 rounded-full font-semibold"
          />
          <Button type="submit" disabled={creatingTeam || !newTeamName.trim()} className="h-11 rounded-full px-6 font-black">
            <Plus className="size-4" />
            {creatingTeam ? 'Creating...' : 'Create team'}
          </Button>
        </form>
      </TeamManagementSection>

      <TeamManagementSection title={`Members (${filtered.length})`} description="Filter the team roster by role or search directly by name and email.">
        {!cohort ? (
          <TeamManagementEmptyState
            title="No teams yet"
            description="Create a team first. Members, submissions, settings, and analytics are scoped to the selected team."
          />
        ) : (
          <>
          <form
            onSubmit={inviteMember}
            className="mb-5 grid gap-3 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 lg:grid-cols-[minmax(0,1fr)_180px_auto]"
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
            <Button type="submit" disabled={inviting || !cohort} className="h-11 rounded-full font-black">
              {inviting ? 'Inviting...' : 'Invite member'}
            </Button>
          </form>

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or email…"
                  className="h-10 rounded-full pl-10 font-semibold"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
                className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
              >
                <option value="all">All roles</option>
                <option value="entrepreneur">Entrepreneurs</option>
                <option value="evaluator">Evaluators</option>
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-2">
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
                    {member.profiles?.email && member.profiles?.full_name && (
                      <div className="mt-0.5 truncate text-xs font-semibold text-[#454745]">
                        {member.profiles.email}
                      </div>
                    )}
                    {member.profiles?.organization && (
                      <div className="mt-0.5 text-xs font-semibold text-[#454745]">
                        {member.profiles.organization}
                      </div>
                    )}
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
          </>
        )}
      </TeamManagementSection>
    </TeamManagementShell>
  )
}
