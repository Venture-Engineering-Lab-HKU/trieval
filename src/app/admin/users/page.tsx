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

const ALL_ROLES: AppRole[] = ['super_admin', 'admin', 'evaluator', 'entrepreneur']

const ROLE_FILTER_LABELS: Record<string, string> = {
  all: 'All users',
  super_admin: 'Platform admins',
  admin: 'Program leads',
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
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-4 text-[#0e0f0c] sm:px-6 lg:px-8">
      <main className="mx-auto w-full max-w-[1760px] space-y-4">

        {/* Header */}
        <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-5 md:p-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Platform operator</p>
              <h1 className="mt-1 text-3xl font-black leading-none md:text-4xl">Users</h1>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                Manage roles for everyone on the platform.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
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
          </div>

          {/* Summary pills */}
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
        </section>

        {/* Table */}
        <section className="overflow-hidden rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white">
          {loading ? (
            <div className="grid min-h-[320px] place-items-center">
              <p className="text-sm font-semibold text-[#454745]">Loading users…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="grid min-h-[280px] place-items-center px-6 text-center">
              <div>
                <UsersRound className="mx-auto size-10 text-[#454745]" />
                <h2 className="mt-4 text-xl font-black">No users found</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">
                  {search ? 'Try a different search term.' : 'No accounts match this filter.'}
                </p>
              </div>
            </div>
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
        </section>
      </main>
    </div>
  )
}
