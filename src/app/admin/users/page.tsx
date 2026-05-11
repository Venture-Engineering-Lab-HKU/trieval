'use client'

import { useEffect, useState, useCallback } from 'react'
import { Search, ShieldCheck, UserCog, UsersRound, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { supabase } from '@/lib/supabase'
import type { AppRole } from '@/lib/auth'
import {
  AdminOperationsEmptyState,
  AdminOperationsHero,
  AdminOperationsSection,
  AdminOperationsShell,
  AdminOperationsStats,
} from '@/components/admin-operations'

interface UserRow {
  user_id: string
  full_name: string | null
  email: string | null
  role: AppRole
  organization: string | null
  created_at: string
}

const ROLE_CONFIG: Record<AppRole, { label: string; color: string; icon: React.ElementType }> = {
  super_admin: {
    label: 'Platform Admin',
    color: 'bg-[#0e0f0c] text-white border-transparent',
    icon: ShieldCheck,
  },
  admin: {
    label: 'Program Lead',
    color: 'bg-[#e2f6d5] text-[#163300] border-[#c8efb1]',
    icon: ShieldCheck,
  },
  team_admin: {
    label: 'Team Admin',
    color: 'bg-[#e2f6d5] text-[#163300] border-[#c8efb1]',
    icon: ShieldCheck,
  },
  evaluator: {
    label: 'Evaluator',
    color: 'bg-[#fff7d6] text-[#5a4700] border-[#f0dda0]',
    icon: UserCog,
  },
  entrepreneur: {
    label: 'Entrepreneur',
    color: 'bg-[#fbfcf8] text-[#454745] border-[rgba(14,15,12,0.12)]',
    icon: UsersRound,
  },
}

const ALL_ROLES: AppRole[] = ['super_admin', 'team_admin', 'evaluator', 'entrepreneur']

const ROLE_FILTER_LABELS: Record<string, string> = {
  all: 'All users',
  super_admin: 'Platform admins',
  admin: 'Program leads',
  team_admin: 'Team admins',
  evaluator: 'Evaluators',
  entrepreneur: 'Entrepreneurs',
}

export default function AdminUsersPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all')
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) return
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        toast.error('Failed to load users')
        return
      }
      const { users: data } = await res.json()
      setUsers(data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    void fetchUsers()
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
    evaluator: users.filter((u) => u.role === 'evaluator').length,
    entrepreneur: users.filter((u) => u.role === 'entrepreneur').length,
  }

  if (checking) return <PageLoader label="Opening users" />
  if (!authorized) return null

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Platform operator"
        title="Users"
        description="Manage roles for everyone on the platform."
        actions={
          <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
                <Input
                  id="users-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email…"
                  className="h-10 rounded-full pl-10 font-semibold"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchUsers}
                disabled={loading}
                className="h-10 rounded-full font-black"
              >
                <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
          </div>
        }
      >
        <AdminOperationsStats
          items={[
            { label: 'Users', value: counts.total },
            { label: 'Platform admins', value: counts.super_admin },
            { label: 'Program leads', value: counts.admin, tone: 'success' },
            { label: 'Evaluators', value: counts.evaluator },
            { label: 'Entrepreneurs', value: counts.entrepreneur },
          ]}
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
        />
        <div className="mt-5 flex flex-wrap gap-2">
            {(['all', 'super_admin', 'admin', 'evaluator', 'entrepreneur'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded-full px-4 py-2 text-sm font-black transition ${
                  roleFilter === r
                    ? 'bg-[#0e0f0c] text-white'
                    : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5]'
                }`}
              >
                {ROLE_FILTER_LABELS[r]}
                <span className="ml-1.5 opacity-60">
                  {r === 'all' ? counts.total : counts[r]}
                </span>
              </button>
            ))}
        </div>
      </AdminOperationsHero>

      <AdminOperationsSection
        title="User directory"
        description="Search the platform user base and change roles directly from the directory."
      >
        <div className="overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white">
          {loading ? (
            <div className="grid min-h-[320px] place-items-center">
              <p className="text-sm font-semibold text-[#454745]">Loading users…</p>
            </div>
          ) : filtered.length === 0 ? (
            <AdminOperationsEmptyState
              title="No users found"
              description={search ? 'Try a different search term.' : 'No accounts match this filter.'}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[rgba(14,15,12,0.08)]">
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Name</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Email</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Organization</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Current role</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Joined</th>
                    <th className="px-6 py-4 text-right text-xs font-black uppercase text-[#454745]">Change role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(14,15,12,0.06)]">
                  {filtered.map((user) => {
                    const cfg = ROLE_CONFIG[user.role]
                    const Icon = cfg.icon
                    return (
                      <tr key={user.user_id} className="group transition hover:bg-[#fbfcf8]">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                              <Icon className="size-4" />
                            </div>
                            <span className="font-black">
                              {user.full_name || <span className="font-semibold text-[#454745]">No name set</span>}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 font-semibold text-[#454745]">
                          {user.email ?? '—'}
                        </td>
                        <td className="px-6 py-4 font-semibold text-[#454745]">
                          {user.organization ?? '—'}
                        </td>
                        <td className="px-6 py-4">
                          <Badge
                            variant="outline"
                            className={`rounded-full border px-3 py-1 font-black text-xs ${cfg.color}`}
                          >
                            {cfg.label}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 font-semibold text-[#454745]">
                          {new Date(user.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end">
                            <select
                              value={user.role}
                              disabled={updatingId === user.user_id}
                              onChange={(e) => handleRoleChange(user.user_id, e.target.value as AppRole)}
                              className="h-9 appearance-none rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-xs font-black text-[#0e0f0c] transition focus:outline-none focus:ring-2 focus:ring-[#9fe870] disabled:opacity-50"
                              aria-label={`Change role for ${user.full_name ?? user.email}`}
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_CONFIG[r].label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminOperationsSection>
    </AdminOperationsShell>
  )
}
