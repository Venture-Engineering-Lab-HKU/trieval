'use client'

import { RefreshCw, Search, ShieldCheck, UserCog, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import type { AppRole } from '@/lib/auth'
import type { AdminDirectoryUser } from '@/lib/profiles/admin-directory-contracts'
import { AdminOperationsHero, AdminOperationsSection, AdminOperationsShell, AdminOperationsStats } from '../admin-operations'

const ROLE_CONFIG: Record<AppRole, { label: string; color: string; icon: React.ElementType }> = {
  super_admin: { label: 'Platform Admin', color: 'bg-foreground text-background border-transparent', icon: ShieldCheck },
  admin: { label: 'Program Lead', color: 'bg-success-surface text-success border-success/25', icon: ShieldCheck },
  user: { label: 'User', color: 'bg-muted text-muted-foreground border-border', icon: UsersRound },
  team_admin: { label: 'Team Admin', color: 'bg-success-surface text-success border-success/25', icon: ShieldCheck },
  evaluator: { label: 'Evaluator', color: 'bg-warning text-warning-foreground border-warning', icon: UserCog },
  entrepreneur: { label: 'Entrepreneur', color: 'bg-muted text-muted-foreground border-border', icon: UsersRound },
}

// Match the server's three writable roles. Displaying a legacy role grants none.
const ALL_ROLES: AppRole[] = ['super_admin', 'admin', 'user']
const ROLE_FILTER_LABELS = { all: 'All users', super_admin: 'Platform admins', admin: 'Program leads', user: 'Users' }

export function UserDirectoryScreen({ users, filtered, counts, readState, search, roleFilter, updatingId,
  onSearchChange, onRoleFilterChange, onRefresh, onRoleChange,
}: {
  users: AdminDirectoryUser[]
  filtered: AdminDirectoryUser[]
  counts: { total: number; super_admin: number; admin: number; user: number }
  readState: 'loading' | 'ready' | 'unavailable'
  search: string
  roleFilter: 'all' | AppRole
  updatingId: string | null
  onSearchChange: (value: string) => void
  onRoleFilterChange: (value: 'all' | AppRole) => void
  onRefresh: () => void
  onRoleChange: (id: string, role: AppRole) => void
}) {
  const value = (count: number) => readState === 'ready' ? count : readState === 'loading' ? 'Loading' : 'Unavailable'
  return <AdminOperationsShell>
    <AdminOperationsHero eyebrow="Platform operator" title="Users" description="Manage roles for everyone on the platform."
      actions={<div className="flex min-w-0 max-w-full flex-wrap items-end gap-3">
        <Field id="users-search" label="Search users" hint="Search name, email or organization.">
          {control => <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input {...control} type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Search users…" className="pl-10" />
          </div>}
        </Field>
        <Button type="button" variant="outline" onClick={onRefresh} disabled={readState === 'loading'}>
          <RefreshCw aria-hidden="true" className={`size-4 ${readState === 'loading' ? 'animate-spin' : ''}`} />Refresh
        </Button>
      </div>}>
      <AdminOperationsStats items={[
        { label: 'Users', value: value(counts.total) }, { label: 'Platform admins', value: value(counts.super_admin) },
        { label: 'Program leads', value: value(counts.admin), tone: 'success' }, { label: 'Normal users', value: value(counts.user) },
      ]} columnsClassName="grid-cols-2 sm:grid-cols-4" />
      <div role="group" aria-label="Filter users by role" className="mt-5 flex flex-wrap gap-2">
        {(['all', 'super_admin', 'admin', 'user'] as const).map(role => <Button key={role} type="button"
          variant={roleFilter === role ? 'secondary' : 'outline'} aria-pressed={roleFilter === role} onClick={() => onRoleFilterChange(role)}>
          {ROLE_FILTER_LABELS[role]}<span className="ml-1 text-muted-foreground">{value(role === 'all' ? counts.total : counts[role])}</span>
        </Button>)}
      </div>
    </AdminOperationsHero>
    <AdminOperationsSection title="User directory" description="Search the platform user base and change roles directly from the directory.">
      {readState === 'loading' ? <ContentState kind="loading" description="Loading users…" />
        : readState === 'unavailable' ? <ContentState kind="unavailable" title="User directory unavailable"
          description="Users could not be loaded. Retry the directory before changing roles."
          action={<Button type="button" variant="outline" onClick={onRefresh}>Retry users</Button>} />
          : filtered.length === 0 ? <ContentState kind={users.length === 0 ? 'empty' : 'no-matches'} title="No users found"
            description={search ? 'Try a different search term.' : 'No accounts match this filter.'} />
            : <div className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border" role="region" aria-label="User directory table" tabIndex={0}>
              <table className="w-full text-sm">
                <caption className="sr-only">Platform users and role management</caption>
                <thead><tr className="border-b border-border bg-muted/40">
                  {['Name', 'Email', 'Organization', 'Current role', 'Joined', 'Change role'].map(label => <th key={label} scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">{label}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-border">{filtered.map(user => {
                  const config = ROLE_CONFIG[user.role]
                  const Icon = config.icon
                  return <tr key={user.user_id} className="align-top hover:bg-muted/40" aria-busy={updatingId === user.user_id}>
                    <th scope="row" className="px-4 py-4 text-left font-semibold">
                      <div className="flex items-center gap-3"><Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        <span className="break-words">{user.full_name || 'No name set'}</span></div>
                    </th>
                    <td className="break-words px-4 py-4 text-muted-foreground">{user.email ?? '—'}</td>
                    <td className="break-words px-4 py-4 text-muted-foreground">{user.organization ?? '—'}</td>
                    <td className="px-4 py-4"><Badge variant="outline" className={config.color}>{config.label}</Badge></td>
                    <td className="px-4 py-4 text-muted-foreground">{new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="min-w-48 px-4 py-4">
                      <Field id={`role-${user.user_id}`} label={`Change role for ${user.full_name || user.email || user.user_id}`}>
                        {control => <NativeSelect {...control} value={user.role} disabled={updatingId === user.user_id}
                          onChange={event => onRoleChange(user.user_id, event.target.value as AppRole)}>
                          {!ALL_ROLES.includes(user.role) ? <option value={user.role} disabled>{config.label} (current)</option> : null}
                          {ALL_ROLES.map(role => <option key={role} value={role}>{ROLE_CONFIG[role].label}</option>)}
                        </NativeSelect>}
                      </Field>
                    </td>
                  </tr>
                })}</tbody>
              </table>
            </div>}
    </AdminOperationsSection>
  </AdminOperationsShell>
}
