'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { supabase } from '@/lib/supabase'
import type { AppRole } from '@/lib/auth'
import { UserDirectoryScreen } from '@/components/admin/users/user-directory-screen'
import type { AdminDirectoryUser } from '@/lib/profiles/admin-directory-contracts'

export default function AdminUsersPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [users, setUsers] = useState<AdminDirectoryUser[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [readState, setReadState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const readGeneration = useRef(0)

  const fetchUsers = useCallback(async () => {
    const generation = ++readGeneration.current
    const current = () => generation === readGeneration.current
    setReadState('loading')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) throw new Error('Sign in to load users')
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed to load users')
      const { users: data } = await res.json()
      if (!Array.isArray(data) || data.some(user => !user || typeof user.user_id !== 'string' ||
        !['super_admin', 'admin', 'user', 'team_admin', 'evaluator', 'entrepreneur'].includes(user.role) ||
        ['full_name', 'email', 'organization'].some(key => user[key] !== null && typeof user[key] !== 'string') ||
        typeof user.created_at !== 'string')) throw new Error('Invalid user directory response')
      if (!current()) return
      setUsers(data)
      setReadState('ready')
    } catch (error) {
      if (!current()) return
      setReadState('unavailable')
      console.error('User directory read failed:', error)
      toast.error('Failed to load users')
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    void fetchUsers()
    const reads = readGeneration
    return () => { reads.current++ }
  }, [authorized, fetchUsers])

  const handleRoleChange = async (userId: string, newRole: AppRole) => {
    setUpdatingId(userId)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      const res = await fetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role: newRole }),
      })
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}))
        toast.error(error ?? 'Failed to update role')
        return
      }
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, role: newRole } : u))
      )
      toast.success('Role updated')
    } finally {
      setUpdatingId(null)
    }
  }

  const filtered = users.filter((u) => {
    const q = search.toLowerCase()
    const matchesSearch =
      !q ||
      (u.full_name ?? '').toLowerCase().includes(q) ||
      (u.email ?? '').toLowerCase().includes(q) ||
      (u.organization ?? '').toLowerCase().includes(q)
    const matchesRole = roleFilter === 'all' || u.role === roleFilter
    return matchesSearch && matchesRole
  })

  const counts = {
    total: users.length,
    super_admin: users.filter((u) => u.role === 'super_admin').length,
    admin: users.filter((u) => u.role === 'admin').length,
    user: users.filter((u) => u.role === 'user').length,
  }

  if (checking) return <PageLoader label="Opening users" />
  if (!authorized) return null

  return <UserDirectoryScreen users={users} filtered={filtered} counts={counts} readState={readState}
    search={search} roleFilter={roleFilter} updatingId={updatingId} onSearchChange={setSearch}
    onRoleFilterChange={setRoleFilter} onRefresh={fetchUsers} onRoleChange={handleRoleChange} />
}
