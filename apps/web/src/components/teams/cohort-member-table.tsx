'use client'

import { useEffect, useState, useCallback } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, Search, Users, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import type { CohortMember } from '@/lib/types'
import { TeamManagementEmptyState, TeamRoleBadge } from '@/components/teams/team-management'

interface Profile {
  user_id: string
  full_name: string | null
  organization?: string | null
  expertise?: string | null
  role: string
}

interface CohortMemberTableProps {
  cohortId: string
}

type Tab = 'entrepreneur' | 'evaluator'

export function CohortMemberTable({ cohortId }: CohortMemberTableProps) {
  const [activeTab, setActiveTab] = useState<Tab>('entrepreneur')
  const [members, setMembers] = useState<CohortMember[]>([])
  const [allUsers, setAllUsers] = useState<Profile[]>([])
  const [loadingMembers, setLoadingMembers] = useState(true)
  const [addingUserId, setAddingUserId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [memberSearch, setMemberSearch] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [showAddPanel, setShowAddPanel] = useState(false)

  const token = async () => {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? ''
  }

  const fetchMembers = useCallback(async () => {
    setLoadingMembers(true)
    try {
      const t = await token()
      const res = await fetch(`/api/cohorts/${cohortId}/members`, {
        headers: { Authorization: `Bearer ${t}` },
      })
      if (!res.ok) throw new Error(await res.text())
      const { members: data } = await res.json()
      setMembers(data)
    } catch {
      toast.error('Failed to load members')
    } finally {
      setLoadingMembers(false)
    }
  }, [cohortId])

  const fetchUsers = useCallback(async () => {
    try {
      const t = await token()
      // Fetch entrepreneurs AND evaluators from the platform
      const [entRes, evalRes] = await Promise.all([
        fetch('/api/admin/users?role=entrepreneur', { headers: { Authorization: `Bearer ${t}` } }),
        fetch('/api/admin/users?role=evaluator', { headers: { Authorization: `Bearer ${t}` } }),
      ])
      const entData = entRes.ok ? (await entRes.json()).users : []
      const evalData = evalRes.ok ? (await evalRes.json()).users : []
      setAllUsers([...entData, ...evalData])
    } catch {
      // silently fail; users list is just for the add panel
    }
  }, [])

  useEffect(() => {
    void fetchMembers()
    void fetchUsers()
  }, [fetchMembers, fetchUsers])

  const handleAdd = async (userId: string, role: Tab) => {
    setAddingUserId(userId)
    try {
      const t = await token()
      const res = await fetch(`/api/cohorts/${cohortId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ user_id: userId, role }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        toast.error(error ?? 'Failed to add member')
        return
      }
      toast.success('Member added')
      await fetchMembers()
    } finally {
      setAddingUserId(null)
    }
  }

  const handleRemove = async (memberId: string) => {
    setRemovingId(memberId)
    try {
      const t = await token()
      const res = await fetch(`/api/cohorts/${cohortId}/members/${memberId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${t}` },
      })
      if (!res.ok) {
        toast.error('Failed to remove member')
        return
      }
      toast.success('Member removed')
      await fetchMembers()
    } finally {
      setRemovingId(null)
    }
  }

  const tabMembers = members
    .filter((m) => m.role === activeTab)
    .filter((m) => {
      const q = memberSearch.toLowerCase()
      if (!q) return true
      const name = (m.profile?.full_name ?? '').toLowerCase()
      return name.includes(q)
    })

  const memberUserIds = new Set(members.map((m) => m.user_id))
  const eligibleUsers = allUsers
    .filter((u) => u.role === activeTab)
    .filter((u) => !memberUserIds.has(u.user_id))
    .filter((u) => {
      const q = userSearch.toLowerCase()
      if (!q) return true
      return (u.full_name ?? '').toLowerCase().includes(q) || (u.organization ?? '').toLowerCase().includes(q)
    })

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'entrepreneur', label: 'Entrepreneurs', icon: Users },
    { key: 'evaluator', label: 'Evaluators', icon: UserCheck },
  ]

  return (
    <div className="space-y-4">
      {/* Tabs */}
      <div className="flex items-center gap-2">
        {tabs.map(({ key, label, icon: Icon }) => {
          const count = members.filter((m) => m.role === key).length
          const active = activeTab === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => { setActiveTab(key); setShowAddPanel(false); setMemberSearch('') }}
              className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-black transition ${
                active
                  ? 'bg-[#0e0f0c] text-white'
                  : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <Icon className="size-4" />
              {label}
              <span className={`rounded-full px-2 py-0.5 text-xs font-black ${active ? 'bg-white/20' : 'bg-[#e2f6d5] text-[#163300]'}`}>
                {count}
              </span>
            </button>
          )
        })}

        <div className="ml-auto">
          <Button
            size="sm"
            onClick={() => setShowAddPanel((prev) => !prev)}
            className="rounded-full font-black"
          >
            <Plus className="size-4" />
            Add {activeTab === 'entrepreneur' ? 'Entrepreneur' : 'Evaluator'}
          </Button>
        </div>
      </div>

      {/* Add panel */}
      {showAddPanel && (
        <div className="rounded-[20px] border border-[#9fe870] bg-[#f2fde8] p-4">
          <p className="text-sm font-black text-[#163300]">
            Add a platform {activeTab} to this team
          </p>
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
            <Input
              placeholder="Search by name or org…"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="pl-10 font-semibold"
            />
          </div>
          <div className="mt-3 max-h-48 overflow-y-auto space-y-2">
            {eligibleUsers.length === 0 ? (
              <p className="py-4 text-center text-sm font-semibold text-[#454745]">
                {userSearch ? 'No matches found' : 'All eligible users are already members'}
              </p>
            ) : (
              eligibleUsers.map((u) => (
                <div key={u.user_id} className="flex items-center justify-between gap-3 rounded-[14px] bg-white px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black">{u.full_name ?? u.user_id}</p>
                    {u.organization && (
                      <p className="truncate text-xs font-semibold text-[#454745]">{u.organization}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={addingUserId === u.user_id}
                    onClick={() => handleAdd(u.user_id, activeTab)}
                    className="shrink-0 rounded-full font-black"
                  >
                    {addingUserId === u.user_id ? 'Adding…' : 'Add'}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Member search */}
      {tabMembers.length > 5 && (
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
          <Input
            placeholder={`Search ${activeTab}s…`}
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            className="h-11 rounded-full pl-11 font-semibold"
          />
        </div>
      )}

      {/* Member list */}
      {loadingMembers ? (
        <div className="rounded-[20px] bg-[#fbfcf8] px-6 py-10 text-center text-sm font-semibold text-[#454745]">
          Loading members…
        </div>
      ) : tabMembers.length === 0 ? (
        <TeamManagementEmptyState
          title={memberSearch ? 'No members match your search' : `No ${activeTab}s in this team yet`}
          description="Use the Add button above to bring platform users into this team."
        />
      ) : (
        <div className="divide-y divide-[rgba(14,15,12,0.06)] rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white overflow-hidden">
          {tabMembers.map((member) => (
            <div key={member.cohort_member_id} className="flex items-center gap-4 px-5 py-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#e2f6d5] text-sm font-black text-[#163300]">
                {(member.profile?.full_name ?? '?')[0]?.toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black">{member.profile?.full_name ?? member.user_id}</p>
                {member.role_mismatch ? (
                  <p className="truncate text-xs font-bold text-[#8a1f1f]">
                    Account role is {member.account_role ?? member.profile?.role ?? 'unknown'}; remove this mismatched membership.
                  </p>
                ) : null}
                {member.profile?.organization && (
                  <p className="truncate text-xs font-semibold text-[#454745]">{member.profile.organization}</p>
                )}
                {member.profile?.expertise && (
                  <p className="truncate text-xs font-semibold text-[#9fe870]">{member.profile.expertise}</p>
                )}
              </div>
              <TeamRoleBadge role={member.role} />
              <button
                type="button"
                disabled={removingId === member.cohort_member_id}
                onClick={() => handleRemove(member.cohort_member_id)}
                aria-label={`Remove ${member.profile?.full_name ?? member.user_id}`}
                className="shrink-0 grid size-8 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] text-[#454745] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
