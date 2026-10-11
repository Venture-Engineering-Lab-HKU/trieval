'use client'

import Link from 'next/link'
import { Archive, ExternalLink, Plus, Search, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import type { AdminTeamRow, TeamDirectoryStats, TeamReadState, TeamStatusFilter } from '@/lib/workspace/team-management/contracts'
import { TeamManagementHero, TeamManagementSection, TeamManagementShell, TeamManagementStats } from '../team-management'

const PROGRAM_TYPE_LABELS: Record<string, string> = {
  incubator: 'Incubator', course: 'Course', accelerator: 'Accelerator', competition: 'Competition', other: 'Other',
}

export function TeamDirectoryScreen({ cohorts, filteredCohorts, stats, readState, search, statusFilter, archiving,
  onSearchChange, onStatusFilterChange, onArchive, onRetry,
}: {
  cohorts: AdminTeamRow[]
  filteredCohorts: AdminTeamRow[]
  stats: TeamDirectoryStats
  readState: TeamReadState
  search: string
  statusFilter: TeamStatusFilter
  archiving: string | null
  onSearchChange: (value: string) => void
  onStatusFilterChange: (value: TeamStatusFilter) => void
  onArchive: (id: string, name: string) => void
  onRetry: () => void
}) {
  const value = (count: number) => readState === 'ready' ? count : readState === 'loading' ? 'Loading' : 'Unavailable'
  return <TeamManagementShell>
    <TeamManagementHero eyebrow="Super Admin" title="Teams" description="Manage programs, leads, and member counts across the workspace."
      actions={<Button asChild><Link href="/admin/teams/new"><Plus aria-hidden="true" className="size-4" />New team</Link></Button>}>
      <TeamManagementStats columnsClassName="grid-cols-2 sm:grid-cols-4" items={[
        { label: 'Teams', value: value(stats.total) }, { label: 'Active', value: value(stats.active), tone: 'success' },
        { label: 'Members', value: value(stats.totalMembers) }, { label: 'Program types', value: value(stats.types) },
      ]} />
      <div className="mt-5 flex min-w-0 flex-wrap items-end gap-4">
        <div className="w-full max-w-xl"><Field label="Search teams" hint="Search name, description or available lead name.">
          {control => <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input {...control} type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Search teams, leads…" className="pl-10" /></div>}
        </Field></div>
        <div role="group" aria-label="Filter teams by status" className="flex flex-wrap gap-2">
          {(['active', 'archived', 'all'] as const).map(status => <Button key={status} type="button" variant={statusFilter === status ? 'secondary' : 'outline'} aria-pressed={statusFilter === status} onClick={() => onStatusFilterChange(status)}>
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </Button>)}
        </div>
      </div>
    </TeamManagementHero>
    <TeamManagementSection title="Team directory" description="Open a team to manage members, settings, and assigned leads.">
      {readState === 'loading' ? <ContentState kind="loading" description="Loading teams…" />
        : readState === 'unavailable' ? <ContentState kind="unavailable" title="Teams unavailable" description="The team directory could not be loaded. This is not an empty directory."
          action={<Button type="button" variant="outline" onClick={onRetry}>Retry teams</Button>} />
          : filteredCohorts.length === 0 ? <ContentState kind={cohorts.length > 0 ? 'no-matches' : 'empty'} title={search ? 'No teams match your search' : 'No teams yet'}
            description={search ? 'Try a different search term.' : 'No teams were returned for this status filter.'}
            action={!search ? <Button asChild><Link href="/admin/teams/new"><Plus aria-hidden="true" className="size-4" />Create first team</Link></Button> : undefined} />
            : <div role="region" aria-label="Team directory table" tabIndex={0} className="max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-border">
              <table className="w-full text-sm">
                <caption className="sr-only">Team programs, assigned leads, membership counts and management actions</caption>
                <thead><tr className="border-b border-border bg-muted/40">
                  {['Team', 'Type', 'Program lead', 'Members', 'Status', 'Actions'].map(label => <th key={label} scope="col" className="px-4 py-3 text-left font-semibold text-muted-foreground">{label}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-border">{filteredCohorts.map(cohort => <tr key={cohort.cohort_id} className="align-top hover:bg-muted/40" aria-busy={archiving === cohort.cohort_id}>
                  <th scope="row" className="min-w-48 px-4 py-4 text-left font-semibold"><span className="break-words">{cohort.name}</span>
                    {cohort.description ? <p className="mt-1 max-w-sm break-words text-xs font-normal text-muted-foreground">{cohort.description}</p> : null}</th>
                  <td className="px-4 py-4">{cohort.program_type ? <Badge variant="outline">{Object.hasOwn(PROGRAM_TYPE_LABELS, cohort.program_type) ? PROGRAM_TYPE_LABELS[cohort.program_type] : cohort.program_type}</Badge> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="break-words px-4 py-4">{cohort.admin_profile?.full_name ?? (cohort.admin_user_id ? 'Lead details unavailable' : 'Unassigned')}</td>
                  <td className="px-4 py-4"><span className="inline-flex items-center gap-2"><Users aria-hidden="true" className="size-4 text-muted-foreground" />{cohort.member_count ?? 0}</span></td>
                  <td className="px-4 py-4"><Badge variant={cohort.status === 'active' ? 'default' : 'secondary'}>{cohort.status}</Badge></td>
                  <td className="px-4 py-4"><div className="flex flex-wrap justify-end gap-2">
                    <Button asChild size="sm" variant="outline"><Link href={`/admin/teams/${cohort.cohort_id}`} aria-label={`Open ${cohort.name}`}><ExternalLink aria-hidden="true" className="size-4" />Open</Link></Button>
                    {cohort.status === 'active' ? <Button type="button" size="sm" variant="ghost" disabled={archiving === cohort.cohort_id} onClick={() => onArchive(cohort.cohort_id, cohort.name)} aria-label={`Archive ${cohort.name}`}>
                      <Archive aria-hidden="true" className="size-4" />{archiving === cohort.cohort_id ? '…' : 'Archive'}
                    </Button> : null}
                  </div></td>
                </tr>)}</tbody>
              </table>
            </div>}
    </TeamManagementSection>
  </TeamManagementShell>
}
