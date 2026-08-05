'use client'

import { useState } from 'react'
import { Plus, Trash2, Loader2, BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-[#163300] shrink-0" />
        <span className="text-sm font-semibold text-[#0e0f0c]">
          {cohortId ? 'Team rubric' : 'Rubric Group'}
        </span>
        {activeGroup && (
          <Badge
            variant="outline"
            className="text-xs border-[#163300] text-[#163300] bg-[#e2f6d5]"
          >
            Active
          </Badge>
        )}
      </div>

      {cohortId && groups.length === 0 ? (
        <p className="rounded-[14px] border border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] px-3 py-2 text-xs font-semibold text-[#454745]">
          This team is using the system default rubric. Edit the criteria below and save to create a team-owned rubric.
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        {/* Group switcher */}
        <Select
          value={activeGroupId || ''}
          onValueChange={handleActivate}
          disabled={switching !== null}
        >
          <SelectTrigger className="flex-1 border-gray-200 focus:ring-[#163300]">
            {switching ? (
              <span className="flex items-center gap-2 text-gray-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Switching...
              </span>
            ) : (
              <SelectValue placeholder="Select a rubric group" />
            )}
          </SelectTrigger>
          <SelectContent>
            {groups.map((g) => (
              <SelectItem key={g.group_id} value={g.group_id}>
                <span className="flex items-center gap-2">
                  {g.name}
                  {g.is_active && (
                    <span className="text-xs text-[#163300] font-medium">(active)</span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Delete active group is prevented; show delete for non-active when selected via list */}
        {activeGroup && !activeGroup.is_active && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleDelete(activeGroup)}
            disabled={deleting !== null}
            className="h-10 px-3 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
          >
            {deleting === activeGroup.group_id ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </Button>
        )}

        {/* New group button */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowNewInput(!showNewInput)}
          className="h-10 px-3 border-gray-200 text-gray-600 hover:border-[#163300] hover:text-[#0e0f0c]"
        >
          <Plus className="h-4 w-4 mr-1" />
          New
        </Button>
      </div>

      {/* Delete any group from the list */}
      {groups.filter((g) => !g.is_active).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {groups
            .filter((g) => !g.is_active)
            .map((g) => (
              <span
                key={g.group_id}
                className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-600 rounded px-2 py-0.5"
              >
                {g.name}
                <button
                  onClick={() => handleDelete(g)}
                  disabled={deleting === g.group_id}
                  className="ml-0.5 hover:text-red-600 transition-colors"
                  aria-label={`Delete ${g.name}`}
                >
                  {deleting === g.group_id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                </button>
              </span>
            ))}
        </div>
      )}

      {/* Inline new group creation */}
      {showNewInput && (
        <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg border border-dashed border-gray-300">
          <Input
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="e.g. HKU X HKSTP 2027"
            className="flex-1 h-9 text-sm border-gray-200 focus-visible:ring-[#163300]"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
              if (e.key === 'Escape') {
                setShowNewInput(false)
                setNewGroupName('')
              }
            }}
            autoFocus
          />
          <Button
            size="sm"
            onClick={handleCreate}
            disabled={creating || !newGroupName.trim()}
            className="h-9 bg-[#163300] hover:bg-[#0e0f0c] text-white text-sm"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Create'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setShowNewInput(false)
              setNewGroupName('')
            }}
            className="h-9 text-gray-500"
          >
            Cancel
          </Button>
        </div>
      )}

      {activeGroup?.description && (
        <p className="text-xs text-gray-500 italic">{activeGroup.description}</p>
      )}
    </div>
  )
}
