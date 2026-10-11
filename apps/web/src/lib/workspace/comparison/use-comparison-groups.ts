'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { JudgeAssignmentMode, LLMProvider } from '@/lib/types'
import type { ComparisonTrack } from '@/lib/workspace/comparison-track'
import type { SubmissionQueueItem } from '@/lib/workspace/comparison-group-submissions'
import type { GroupListItem, JudgeOption } from './contracts'
import type { ComparisonClient } from './client'
import { comparisonClient } from './browser-client'
import { comparisonQueueSummary, comparisonPdfItems, uniqueQueueAdditions, hasTeamName, isQueueItemPending } from './queue'

const DEFAULT_PROVIDER: LLMProvider = 'openai-gpt-oss-120b'

type Props = {
  authorized: boolean
  navigate: (url: string) => void
  client?: ComparisonClient
}

export function useComparisonGroups({ authorized, navigate, client = comparisonClient }: Props) {
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedTrack, setSelectedTrack] = useState<ComparisonTrack>('Others')
  const [judgeAssignmentMode, setJudgeAssignmentMode] = useState<JudgeAssignmentMode>('fixed')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [queue, setQueue] = useState<SubmissionQueueItem[]>([])
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [groups, setGroups] = useState<GroupListItem[]>([])
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const trackJudges = useMemo(
    () =>
      judges.filter((judge) =>
        !judge.comparison_tracks ||
        judge.comparison_tracks.length === 0 ||
        judge.comparison_tracks.includes(selectedTrack)
      ),
    [judges, selectedTrack]
  )

  const queueSummary = useMemo(() => {
    const summary = comparisonQueueSummary(queue)
    return { total: summary.total, ready: summary.readyCount, needsTeam: summary.needsTeamCount, uploaded: summary.addedCount }
  }, [queue])

  const groupSummary = useMemo(() => {
    const totalSubmissions = groups.reduce((sum, group) => sum + (group.totals?.total_decks || 0), 0)
    const readyGroups = groups.filter((group) => group.status === 'completed').length
    const runningGroups = groups.filter((group) => group.status === 'running').length

    return {
      total: groups.length,
      totalSubmissions,
      readyGroups,
      runningGroups,
    }
  }, [groups])

  const loadInitialData = useCallback(async () => {
    setLoading(true)
    try {
      setGroups(await client.loadIndex(cohortFilter, setJudges))
    } catch (error) {
      console.error(error)
      toast.error('Failed to load review groups')
    } finally {
      setLoading(false)
    }
  }, [cohortFilter, client])

  useEffect(() => {
    if (!authorized) return
    void loadInitialData()
  }, [authorized, loadInitialData])

  const appendQueueItems = (items: SubmissionQueueItem[]) => {
    if (items.length === 0) return

    const uniqueItems = uniqueQueueAdditions(queue, items)

    if (uniqueItems.length === 0) {
      toast.error('These PDFs are already in the queue')
      return
    }

    if (uniqueItems.length < items.length) {
      toast('Some duplicate PDFs were skipped')
    }

    setQueue((previous) => [...previous, ...uniqueItems])
  }

  const handleFiles = (files: FileList | null) => {
    const pdfItems = comparisonPdfItems(files, 'create')

    if (pdfItems.length === 0) {
      toast.error('Select PDF files')
      return
    }

    appendQueueItems(pdfItems)
  }

  const updateQueueItem = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setQueue((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item
      )
    )
  }

  const removeQueueItem = (id: string) => {
    setQueue((previous) => previous.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((previous) => {
      if (previous.includes(judgeId)) {
        return previous.filter((id) => id !== judgeId)
      }

      return [...previous, judgeId]
    })
  }

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      toast.error('Group name is required')
      return
    }

    if (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0) {
      toast.error('Select at least one judge for a fixed panel')
      return
    }

    if (queue.length === 0) {
      toast.error('Add at least one PDF')
      return
    }

    if (queueSummary.ready === 0) {
      toast.error('Add at least one PDF with a submission name')
      return
    }

    setCreating(true)

    try {
      const groupId = await client.createGroup({
        name: groupName.trim(), track: selectedTrack, llm_provider: DEFAULT_PROVIDER, judge_assignment_mode: judgeAssignmentMode,
        ...(judgeAssignmentMode === 'fixed' ? { judge_ids: selectedJudgeIds } : {}),
      })

      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]

        if (!isQueueItemPending(item) || !hasTeamName(item)) {
          continue
        }

        updateQueueItem(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await client.createPdfSubmission(item, index, teamCache, groupId)
          successCount += 1
          updateQueueItem(item.id, { status: 'success', deckId })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to create submission'
          updateQueueItem(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount === 0) {
        toast.error('Group created, but no PDFs were added')
        await loadInitialData()
        navigate(`/admin/comparison-groups/${groupId}`)
        return
      }

      toast.success(`Review group created with ${successCount} PDF${successCount === 1 ? '' : 's'}`)

      setGroupName('')
      setSelectedTrack('Others')
      setJudgeAssignmentMode('fixed')
      setSelectedJudgeIds([])
      setQueue([])
      setShowCreateModal(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }

      await loadInitialData()
      navigate(`/admin/comparison-groups/${groupId}`)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to create review group')
    } finally {
      setCreating(false)
    }
  }

  const createDisabled =
    creating ||
    !groupName.trim() ||
    queue.length === 0 ||
    queueSummary.ready === 0 ||
    (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0)

  return {
    loading,
    creating,
    groupName,
    selectedTrack,
    judgeAssignmentMode,
    selectedJudgeIds,
    queue,
    judges,
    groups,
    showCreateModal,
    cohortFilter,
    fileInputRef,
    trackJudges,
    queueSummary,
    groupSummary,
    createDisabled,
    handleFiles,
    updateQueueItem,
    removeQueueItem,
    clearQueue,
    toggleJudge,
    handleCreateGroup,
    setGroupName,
    setSelectedTrack,
    setJudgeAssignmentMode,
    setSelectedJudgeIds,
    setShowCreateModal,
    setCohortFilter,
  }
}

export type ComparisonGroupsController = ReturnType<typeof useComparisonGroups>
