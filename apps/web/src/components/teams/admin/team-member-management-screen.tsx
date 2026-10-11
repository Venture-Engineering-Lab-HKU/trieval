'use client'

import { Plus, Search, Trash2, UserCheck, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { TeamRoleBadge } from '../team-management'
import type { AdminTeamMember, MembershipCandidate, MembershipRole, TeamReadState } from '@/lib/workspace/team-management/contracts'

export function TeamMemberManagementScreen({ activeTab, members, tabMembers, eligibleUsers, membersState, usersState,
  memberSearch, userSearch, showAddPanel, addingUserId, removingId, onTabChange, onToggleAddPanel,
  onMemberSearchChange, onUserSearchChange, onAdd, onRemove, onRetryMembers, onRetryUsers,
}: {
  activeTab: MembershipRole
  members: AdminTeamMember[]
  tabMembers: AdminTeamMember[]
  eligibleUsers: MembershipCandidate[]
  membersState: TeamReadState
  usersState: TeamReadState
  memberSearch: string
  userSearch: string
  showAddPanel: boolean
  addingUserId: string | null
  removingId: string | null
  onTabChange: (role: MembershipRole) => void
  onToggleAddPanel: () => void
  onMemberSearchChange: (value: string) => void
  onUserSearchChange: (value: string) => void
  onAdd: (id: string, role: MembershipRole) => void
  onRemove: (id: string) => void
  onRetryMembers: () => void
  onRetryUsers: () => void
}) {
  const memberReady = membersState === 'ready'
  const canAdd = memberReady && usersState === 'ready'
  const tabs = [{ key: 'entrepreneur', label: 'Entrepreneurs', icon: Users }, { key: 'evaluator', label: 'Evaluators', icon: UserCheck }] as const
  return <div className="@container min-w-0 space-y-5">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="Choose membership role" className="flex flex-wrap gap-2">{tabs.map(({ key, label, icon: Icon }) => <Button key={key} type="button"
        variant={activeTab === key ? 'secondary' : 'outline'} aria-pressed={activeTab === key} onClick={() => onTabChange(key)}>
        <Icon aria-hidden="true" className="size-4" />{label}<span className="text-muted-foreground">{memberReady ? members.filter(member => member.role === key).length : membersState === 'loading' ? 'Loading' : 'Unavailable'}</span>
      </Button>)}</div>
      <Button type="button" size="sm" onClick={onToggleAddPanel} aria-expanded={showAddPanel}>
        <Plus aria-hidden="true" className="size-4" />Add {activeTab === 'entrepreneur' ? 'Entrepreneur' : 'Evaluator'}
      </Button>
    </div>
    {showAddPanel ? <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] border border-border bg-muted/40 p-4">
      <SectionHeading level={3} title={`Add a platform ${activeTab} to this team`} description="Account role must match the selected team role; existing members are excluded." />
      <Field label="Search eligible users" hint="Search by name or organization.">
        {control => <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input {...control} type="search" value={userSearch} onChange={event => onUserSearchChange(event.target.value)} placeholder="Search by name or org…" className="pl-10" /></div>}
      </Field>
      {usersState === 'loading' ? <ContentState kind="loading" description={`Loading platform ${activeTab}s…`} />
        : usersState === 'unavailable' ? <ContentState kind="unavailable" title="Eligible user directory unavailable" description="This is not an empty eligible-user list. Retry the selected role directory."
          action={<Button type="button" variant="outline" onClick={onRetryUsers}>Retry eligible users</Button>} />
          : !memberReady ? <ContentState kind={membersState} title="Membership check not ready" description="Load the team roster before adding users, so existing memberships can be excluded."
            action={membersState === 'unavailable' ? <Button type="button" variant="outline" onClick={onRetryMembers}>Retry membership check</Button> : undefined} />
            : eligibleUsers.length === 0 ? <ContentState kind={userSearch ? 'no-matches' : 'empty'} description={userSearch ? 'No matches found' : 'No eligible users outside the current team roster.'} />
              : <ul className="grid min-w-0 gap-3 @xl:grid-cols-2">{eligibleUsers.map(user => <li key={user.user_id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] bg-card p-4">
                <div className="min-w-0"><p className="break-words text-sm font-semibold">{user.full_name ?? user.user_id}</p>
                  {user.organization ? <p className="mt-1 break-words text-xs text-muted-foreground">{user.organization}</p> : null}</div>
                <Button type="button" size="sm" variant="outline" disabled={!canAdd || addingUserId === user.user_id}
                  onClick={() => onAdd(user.user_id, activeTab)} aria-label={`Add ${user.full_name ?? user.user_id} as ${activeTab}`}>
                  {addingUserId === user.user_id ? 'Adding…' : 'Add'}
                </Button>
              </li>)}</ul>}
    </section> : null}
    <Field label="Search team members" hint="Search the selected role by name.">
      {control => <div className="relative min-w-0 max-w-xl"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input {...control} type="search" value={memberSearch} onChange={event => onMemberSearchChange(event.target.value)} placeholder={`Search ${activeTab}s…`} className="pl-10" /></div>}
    </Field>
    {membersState === 'loading' ? <ContentState kind="loading" description="Loading members…" />
      : membersState === 'unavailable' ? <ContentState kind="unavailable" title="Team members unavailable" description="The roster could not be loaded for this team. This is not an empty roster."
        action={<Button type="button" variant="outline" onClick={onRetryMembers}>Retry members</Button>} />
        : tabMembers.length === 0 ? <ContentState kind={memberSearch ? 'no-matches' : 'empty'} title={memberSearch ? 'No members match your search' : `No ${activeTab}s in this team yet`}
          description="Use the Add button above to bring platform users into this team." />
          : <ul className="grid min-w-0 gap-3 @xl:grid-cols-2">{tabMembers.map(member => <li key={member.cohort_member_id} className="flex min-w-0 flex-wrap items-start gap-3 rounded-[var(--radius-control)] border border-border bg-card p-4" aria-busy={removingId === member.cohort_member_id}>
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-success-surface text-sm font-semibold text-success">{(member.profile?.full_name ?? '?')[0]?.toUpperCase()}</span>
            <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{member.profile?.full_name ?? member.user_id}</p>
              {member.role_mismatch ? <p className="mt-1 break-words text-xs text-destructive">Account role is {member.account_role ?? member.profile?.role ?? 'unknown'}; remove this mismatched membership.</p> : null}
              {member.profile?.organization ? <p className="mt-1 break-words text-xs text-muted-foreground">{member.profile.organization}</p> : null}
              {member.profile?.expertise ? <p className="mt-1 break-words text-xs text-muted-foreground">{member.profile.expertise}</p> : null}</div>
            <TeamRoleBadge role={member.role} />
            <Button type="button" variant="outline" size="icon-sm" disabled={!memberReady || removingId === member.cohort_member_id} onClick={() => onRemove(member.cohort_member_id)} aria-label={`Remove ${member.profile?.full_name ?? member.user_id}`}>
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </li>)}</ul>}
  </div>
}
