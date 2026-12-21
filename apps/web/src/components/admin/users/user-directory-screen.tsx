'use client'

import { Search } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import type { AppRole } from '@/lib/auth'
import type { AdminDirectoryUser } from '@/lib/profiles/admin-directory-contracts'
import { cn } from '@/lib/utils'

// Admin: everyone with an account (owner-approved redesign, 21 December 2026).
// Admin is a switch on an account, not a different kind of account: on is the
// system admin role, off is a normal user. The server decides what is allowed.

const OTHER_ROLES: Partial<Record<AppRole, string>> = { admin: 'Program lead', team_admin: 'Team manager', evaluator: 'Judge', entrepreneur: 'Submitter' }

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
  const ready = readState === 'ready'
  const filters: Array<{ value: 'all' | AppRole; label: string; count: number }> = [{ value: 'all', label: 'All', count: counts.total }, { value: 'super_admin', label: 'Admins', count: counts.super_admin }]
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'
  const toggleAdmin = (user: AdminDirectoryUser) => {
    const name = user.full_name || user.email || 'this person'
    const admin = user.role === 'super_admin'
    const question = admin ? `Stop ${name} being an admin? They keep their account, teams and decks.` : `Make ${name} an admin? Admins can open every team and change the system defaults.`
    if (window.confirm(question)) onRoleChange(user.user_id, admin ? 'user' : 'super_admin')
  }

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header>
        <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Users</h1>
        <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">{ready ? `${counts.total} ${counts.total === 1 ? 'person has' : 'people have'} an account.` : 'Everyone with an account.'}</p>
      </header>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter users by role" className="flex flex-wrap gap-1.5">
          {filters.map(option => (
            <button key={option.value} type="button" aria-pressed={roleFilter === option.value} onClick={() => onRoleFilterChange(option.value)}
              className={cn('h-9 rounded-full px-3.5 text-[0.8125rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', roleFilter === option.value ? 'bg-foreground text-background' : 'bg-muted text-foreground hover:bg-neutral-surface')}>
              {option.label} {ready ? <span className="opacity-75">{option.count}</span> : null}
            </button>
          ))}
        </div>
        <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <Input type="search" value={search} onChange={event => onSearchChange(event.target.value)} aria-label="Search users" placeholder="Search by name or email" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
        </div>
      </div>

      {readState === 'unavailable' ? (
        <div role="alert" className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-5">
          <div><p className="text-sm font-bold">Could not load the users</p><p className="mt-0.5 text-[0.8125rem] font-semibold text-muted-foreground">Try again before changing who is an admin.</p></div>
          <Button type="button" variant="outline" className="h-10 font-bold" onClick={onRefresh}>Try again</Button>
        </div>
      ) : (
        <section aria-label="Users" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
          {readState === 'loading' ? (
            <div role="status" aria-label="Loading users" className="px-3">
              {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-6 w-11 rounded-full" /></div>)}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">{users.length === 0 ? 'No one has an account yet.' : 'No users match this search or filter.'}</p>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="User directory table" tabIndex={0}>
              <table className="w-full min-w-[44rem] border-separate border-spacing-0">
                <caption className="sr-only">Everyone with an account, and who is an admin</caption>
                <thead><tr><th scope="col" className={th}>Name</th><th scope="col" className={th}>Email</th><th scope="col" className={th}>Organisation</th><th scope="col" className={th}>Joined</th><th scope="col" className={th}>Admin</th></tr></thead>
                <tbody>
                  {filtered.map((user, index) => {
                    const edge = index === filtered.length - 1 ? '' : 'border-b border-border'
                    const admin = user.role === 'super_admin'
                    const busy = updatingId === user.user_id
                    const name = user.full_name || user.email || 'this person'
                    return (
                      <tr key={user.user_id} aria-busy={busy}>
                        <th scope="row" className={`${td} ${edge} break-words text-left font-bold`}>{user.full_name || 'No name set'}{OTHER_ROLES[user.role] ? <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{OTHER_ROLES[user.role]}</span> : null}</th>
                        <td className={`${td} ${edge} break-words`}>{user.email ?? '–'}</td>
                        <td className={`${td} ${edge} break-words`}>{user.organization ?? '–'}</td>
                        <td className={`${td} ${edge} whitespace-nowrap`}>{new Date(user.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                        <td className={`${td} ${edge}`}>
                          <button type="button" role="switch" aria-checked={admin} aria-label={`Admin: ${name}`} disabled={busy} onClick={() => toggleAdmin(user)}
                            className={cn('relative h-[1.625rem] w-11 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50', admin ? 'bg-foreground' : 'bg-neutral-surface')}>
                            <span aria-hidden="true" className={cn('absolute top-[0.1875rem] size-5 rounded-full bg-card transition-[left]', admin ? 'left-[1.3125rem]' : 'left-[0.1875rem]')} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">Admin is a switch on an account, not a different kind of account. Admins keep the same menu and get the Admin group.</p>
    </PageFrame>
  )
}
