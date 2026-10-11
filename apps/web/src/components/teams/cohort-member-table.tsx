'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { TeamMemberManagementScreen } from '@/components/teams/admin/team-member-management-screen'
import { readTeamMembers, readMembershipCandidates } from '@/lib/workspace/team-management/read'
import type { AdminTeamMember, MembershipCandidate, MembershipRole, TeamReadState } from '@/lib/workspace/team-management/contracts'

interface CohortMemberTableProps { cohortId: string }
type Tab = MembershipRole

// Embedded command owner. The admin-team route and the unchanged APIs own access;
// personal invitation management remains a separate workflow.
export function CohortMemberTable({ cohortId }: CohortMemberTableProps) {
  const [activeTab, setActiveTab] = useState<Tab>('entrepreneur')
  const [memberRows, setMembers] = useState<AdminTeamMember[]>([])
  const [usersByRole, setUsersByRole] = useState<Record<Tab, MembershipCandidate[]>>({ entrepreneur: [], evaluator: [] })
  const [membersState, setMembersState] = useState<TeamReadState>('loading')
  const [memberReadCohortId, setMemberReadCohortId] = useState(cohortId)
  const [usersState, setUsersState] = useState<Record<Tab, TeamReadState>>({ entrepreneur: 'loading', evaluator: 'loading' })
  const [addingUserId, setAddingUserId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [memberSearch, setMemberSearch] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [showAddPanel, setShowAddPanel] = useState(false)
  const readGeneration = useRef({ members: 0, entrepreneur: 0, evaluator: 0 })
  const readsMounted = useRef(false)
  const currentCohortId = useRef(cohortId)
  currentCohortId.current = cohortId

  const token = async () => {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? ''
  }

  const fetchMembers = useCallback(async () => {
    if (!readsMounted.current || cohortId !== currentCohortId.current) return
    const generation = ++readGeneration.current.members
    setMemberReadCohortId(cohortId)
    setMembersState('loading')
    try {
      const t = await token()
      const rows = await readTeamMembers(cohortId, t)
      if (generation !== readGeneration.current.members || cohortId !== currentCohortId.current) return
      setMembers(rows)
      setMembersState('ready')
    } catch {
      if (generation !== readGeneration.current.members || cohortId !== currentCohortId.current) return
      setMembersState('unavailable')
      toast.error('Failed to load members')
    }
  }, [cohortId])

  const fetchUsers = useCallback(async (role: Tab) => {
    if (!readsMounted.current) return
    const generation = ++readGeneration.current[role]
    setUsersState(current => ({ ...current, [role]: 'loading' }))
    try {
      const t = await token()
      const rows = await readMembershipCandidates(role, t)
      if (generation !== readGeneration.current[role]) return
      setUsersByRole(current => ({ ...current, [role]: rows }))
      setUsersState(current => ({ ...current, [role]: 'ready' }))
    } catch {
      if (generation !== readGeneration.current[role]) return
      setUsersState(current => ({ ...current, [role]: 'unavailable' }))
    }
  }, [])

  useEffect(() => {
    const generations = readGeneration.current
    const mounted = readsMounted
    mounted.current = true
    void fetchMembers()
    return () => { mounted.current = false; generations.members++ }
  }, [fetchMembers])

  useEffect(() => {
    const generations = readGeneration.current
    void fetchUsers('entrepreneur')
    void fetchUsers('evaluator')
    return () => {
      generations.entrepreneur++
      generations.evaluator++
    }
  }, [fetchUsers])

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

  const currentMembersState = memberReadCohortId === cohortId ? membersState : 'loading'
  const members = currentMembersState === 'ready' ? memberRows : []
  const allUsers = [...usersByRole.entrepreneur, ...usersByRole.evaluator]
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

  return <TeamMemberManagementScreen activeTab={activeTab} members={members} tabMembers={tabMembers}
    eligibleUsers={eligibleUsers} membersState={currentMembersState} usersState={usersState[activeTab]}
    memberSearch={memberSearch} userSearch={userSearch} showAddPanel={showAddPanel}
    addingUserId={addingUserId} removingId={removingId}
    onTabChange={key => { setActiveTab(key); setShowAddPanel(false); setMemberSearch('') }}
    onToggleAddPanel={() => setShowAddPanel(previous => !previous)}
    onMemberSearchChange={setMemberSearch} onUserSearchChange={setUserSearch}
    onAdd={handleAdd} onRemove={handleRemove} onRetryMembers={() => void fetchMembers()}
    onRetryUsers={() => void fetchUsers(activeTab)} />
}
