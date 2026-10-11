'use client'

import { useState } from 'react'
import { Plus, Trash2, Loader2, BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import type { RubricGroup, EvaluationMetric } from '@/lib/types'

interface Props {
  groups: RubricGroup[]
  activeGroupId: string | null
  currentMetrics: EvaluationMetric[]
  onGroupsChange: (groups: RubricGroup[]) => void
  onActiveGroupChange: (groupId: string, metrics: EvaluationMetric[]) => void
  /** When provided, uses cohort-scoped API endpoints instead of system-level ones. */
  cohortId?: string
}

export function RubricGroupSelector({
  groups,
  activeGroupId,
  currentMetrics,
  onGroupsChange,
  onActiveGroupChange,
  cohortId,
}: Props) {
  const rubricGroupsBase = cohortId
    ? `/api/cohorts/${cohortId}/rubric-groups`
    : '/api/rubric-groups'
  const activateBase = cohortId
    ? (gid: string) => `/api/cohorts/${cohortId}/rubric-groups/${gid}/activate`
    : (gid: string) => `/api/rubric-groups/${gid}/activate`
  const [creating, setCreating] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [showNewInput, setShowNewInput] = useState(false)
  const [switching, setSwitching] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const activeGroup = groups.find((g) => g.group_id === activeGroupId)

  const handleActivate = async (groupId: string) => {
    if (groupId === activeGroupId) return
    setSwitching(groupId)
    try {
      const res = await authFetch(activateBase(groupId), { method: 'POST' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to switch rubric group')
      }
      const data = await res.json()
      const updatedGroups = groups.map((g) => ({
        ...g,
        is_active: g.group_id === groupId,
      }))
      onGroupsChange(updatedGroups)
      onActiveGroupChange(groupId, data.group.metrics)
      toast.success(`Switched to "${data.group.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to switch group')
    } finally {
      setSwitching(null)
    }
  }

  const handleCreate = async () => {
    if (!newGroupName.trim()) {
      toast.error('Group name is required')
      return
    }
    setCreating(true)
    try {
      const res = await authFetch(rubricGroupsBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newGroupName.trim(),
          // Seed the new group with the current metrics as a starting point
          metrics: currentMetrics,
          rejection_reasons: activeGroup?.rejection_reasons || [],
        }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to create group')
      }
      const data = await res.json()
      onGroupsChange([...groups, data.group])
      setNewGroupName('')
      setShowNewInput(false)
      toast.success(`Created "${data.group.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create group')
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (group: RubricGroup) => {
    if (group.is_active) {
      toast.error('Cannot delete the active rubric group')
      return
    }
    // System groups (no cohort_id) cannot be deleted by team admins
    if (cohortId && !group.cohort_id) {
      toast.error('System rubric groups cannot be deleted from a team context')
      return
    }
    if (!confirm(`Delete rubric group "${group.name}"? This cannot be undone.`)) return

    setDeleting(group.group_id)
    try {
      const res = await authFetch(`/api/rubric-groups/${group.group_id}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to delete group')
      }
      onGroupsChange(groups.filter((g) => g.group_id !== group.group_id))
      toast.success(`Deleted "${group.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete group')
    } finally {
      setDeleting(null)
    }
  }

  return (
    <section className="@container min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <BookOpen className="size-4 shrink-0 text-success" />
        <h3 className="text-sm font-semibold">{cohortId ? 'Team rubric' : 'Rubric Group'}</h3>
        {activeGroup ? <Badge variant="outline" className="bg-success-surface text-success">Active</Badge> : null}
      </div>
      {cohortId && groups.length === 0 ? <p className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        This team is using the system default rubric. Edit the criteria below and save to create a team-owned rubric.
      </p> : null}
      <div className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,1fr)_auto] @sm:items-start" aria-busy={switching !== null}>
        <Field label={cohortId ? 'Active team rubric group' : 'Active rubric group'} hint="Choosing a group activates it immediately.">
          {(control) => <NativeSelect {...control} value={activeGroupId || ''} disabled={switching !== null}
            onChange={event => void handleActivate(event.target.value)}>
            <option value="" disabled>{switching ? 'Switching...' : 'Select a rubric group'}</option>
            {groups.map(group => <option key={group.group_id} value={group.group_id}>{group.name}{group.is_active ? ' (active)' : ''}</option>)}
          </NativeSelect>}
        </Field>
        <div className="flex flex-wrap gap-2 @sm:pt-7">
          {activeGroup && !activeGroup.is_active ? <Button type="button" variant="outline" size="icon"
            aria-label={`Delete ${activeGroup.name}`} onClick={() => handleDelete(activeGroup)} disabled={deleting !== null}
            className="text-destructive hover:bg-danger-surface hover:text-destructive">
            {deleting === activeGroup.group_id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button> : null}
          <Button type="button" variant="outline" onClick={() => setShowNewInput(!showNewInput)} aria-expanded={showNewInput}><Plus className="size-4" />New</Button>
        </div>
      </div>
      {groups.filter(group => !group.is_active).length ? <ul aria-label="Inactive rubric groups" className="flex min-w-0 flex-wrap gap-2">
        {groups.filter(group => !group.is_active).map(group => <li key={group.group_id} className="flex min-w-0 max-w-full items-center gap-2 rounded-[var(--radius-control)] bg-muted/40 pl-3 text-sm">
          <span className="min-w-0 break-words">{group.name}</span>
          <Button type="button" variant="ghost" size="icon" onClick={() => handleDelete(group)} disabled={deleting === group.group_id}
            aria-label={`Delete ${group.name}`} className="shrink-0 text-destructive hover:bg-danger-surface hover:text-destructive">
            {deleting === group.group_id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </Button>
        </li>)}
      </ul> : null}
      {showNewInput ? <div className="min-w-0 space-y-3 rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-4" aria-busy={creating}>
        <Field label="New rubric group name" hint="The new group starts with the current metrics. Creating it does not activate it.">
          {(control) => <Input {...control} value={newGroupName} onChange={event => setNewGroupName(event.target.value)}
            placeholder="e.g. HKU X HKSTP 2027" autoFocus
            onKeyDown={event => {
              if (event.key === 'Enter') handleCreate()
              if (event.key === 'Escape') { setShowNewInput(false); setNewGroupName('') }
            }} />}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={handleCreate} disabled={creating || !newGroupName.trim()}>{creating ? <Loader2 className="size-4 animate-spin" /> : 'Create'}</Button>
          <Button type="button" variant="outline" onClick={() => { setShowNewInput(false); setNewGroupName('') }}>Cancel</Button>
        </div>
      </div> : null}
      {activeGroup?.description ? <p className="break-words text-sm text-muted-foreground">{activeGroup.description}</p> : null}
    </section>
  )
}
