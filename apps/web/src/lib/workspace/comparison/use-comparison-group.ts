'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { toast } from 'sonner'
import type { SubmissionQueueItem } from '@/lib/workspace/comparison-group-submissions'
import type { GroupDetailsPayload, DeckRow, JudgeOption, DeckResultDetails, RunMode } from './contracts'
import type { ComparisonClient } from './client'
import { comparisonClient } from './browser-client'
import { comparisonGroupAnalytics } from './read'
import { comparisonPdfItems, uniqueQueueAdditions, comparisonQueueSummary, hasResolvedTeamName } from './queue'
import { downloadComparisonCsv } from './download'

type Props = { groupId: string; authorized: boolean; client?: ComparisonClient }

export function useComparisonGroup({ groupId, authorized, client = comparisonClient }: Props) {
  const [loading, setLoading] = useState(true)
  const [runningMode, setRunningMode] = useState<RunMode | null>(null)
  const [exportingType, setExportingType] = useState<'summary' | 'detailed' | null>(null)
  const [payload, setPayload] = useState<GroupDetailsPayload | null>(null)

  const [availableJudges, setAvailableJudges] = useState<JudgeOption[]>([])
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [uploadQueue, setUploadQueue] = useState<SubmissionQueueItem[]>([])
  const [defaultTeamName, setDefaultTeamName] = useState('')
  const [uploadingDecks, setUploadingDecks] = useState(false)
  const [showAddPdfPanel, setShowAddPdfPanel] = useState(false)
  const [showJudgePanel, setShowJudgePanel] = useState(false)
  const [showExportPanel, setShowExportPanel] = useState(false)
  const [previewDeck, setPreviewDeck] = useState<DeckRow | null>(null)
  const [resultDeck, setResultDeck] = useState<DeckRow | null>(null)
  const [resultDetailsByDeck, setResultDetailsByDeck] = useState<Record<string, DeckResultDetails>>({})
  const [loadingResultDeckId, setLoadingResultDeckId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const initializedJudgeGroupIdRef = useRef<string | null>(null)

  const loadGroup = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoading(true)
    }

    try {
      setPayload(await client.loadGroup(groupId))
    } catch (error) {
      console.error(error)
      toast.error('Failed to load review group')
    } finally {
      setLoading(false)
    }
  }, [groupId, client])

  const loadJudges = useCallback(async () => {
    const { data, error } = await client.loadJudges()
    if (error) {
      console.error(error)
      toast.error('Failed to load judges')
      return
    }
    setAvailableJudges(data)
  }, [client])

  useEffect(() => {
    if (!authorized) return
    loadGroup(true)
    loadJudges()
  }, [authorized, loadGroup, loadJudges])

  useEffect(() => {
    if (!authorized) return
    if (!payload) return
    if (payload.group.status !== 'running') return

    const interval = window.setInterval(() => {
      loadGroup(false)
    }, 3000)

    return () => window.clearInterval(interval)
  }, [authorized, payload, loadGroup])

  useEffect(() => {
    if (!payload) return
    if (initializedJudgeGroupIdRef.current === payload.group.group_id) return

    setSelectedJudgeIds(
      payload.group.judge_assignment_mode === 'fixed'
        ? payload.judges.map((judge) => judge.judge_id)
        : []
    )
    initializedJudgeGroupIdRef.current = payload.group.group_id
  }, [payload])

  const derived = useMemo(() => comparisonGroupAnalytics(payload), [payload])

  const currentJudgeIds = useMemo(
    () => payload?.judges.map((judge) => judge.judge_id) || [],
    [payload?.judges]
  )

  const judgeSelectionChanged = useMemo(() => {
    if (selectedJudgeIds.length === 0) return false
    const selected = [...selectedJudgeIds].sort().join(',')
    const current = [...currentJudgeIds].sort().join(',')
    return selected !== current
  }, [selectedJudgeIds, currentJudgeIds])

  const runLocked = payload?.group.status === 'running'
  const canRunReady = !runLocked && runningMode === null && derived.readyDecks > 0
  const canRetryFailed = !runLocked && runningMode === null && derived.failedDecks > 0
  const canRerunAll = !runLocked && runningMode === null && derived.pdfDecks.length > 0

  const queueSummary = useMemo(() => comparisonQueueSummary(uploadQueue, defaultTeamName), [uploadQueue, defaultTeamName])

  const handleRun = async (mode: RunMode, judgeIds?: string[]) => {
    setRunningMode(mode)
    try {
      const runPayload = await client.run(groupId, mode, judgeIds)

      toast.success(runPayload.message || 'Evaluation started')
      setResultDetailsByDeck({})
      await loadGroup(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start evaluation'
      toast.error(message)
    } finally {
      setRunningMode(null)
    }
  }

  const handleExport = async (type: 'summary' | 'detailed') => {
    setExportingType(type)
    try {
      const blob = await client.exportCsv(groupId, type)
      downloadComparisonCsv(blob, payload?.group.name, type)

      toast.success(`${type} CSV downloaded`)
      setShowExportPanel(false)
    } catch (error) {
      console.error(error)
      toast.error('Export failed')
    } finally {
      setExportingType(null)
    }
  }

  const loadDeckResults = async (deckId: string) => {
    setLoadingResultDeckId(deckId)

    try {
      const details = await client.loadDeckResults(deckId)
      setResultDetailsByDeck(previous => ({ ...previous, [deckId]: details }))
    } catch (error) {
      console.error(error)
      toast.error('Failed to load deck results')
    } finally {
      setLoadingResultDeckId(null)
    }
  }

  const openDeckResults = (deck: DeckRow) => {
    setResultDeck(deck)
    if (!resultDetailsByDeck[deck.deck_id]) {
      void loadDeckResults(deck.deck_id)
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((previous) =>
      previous.includes(judgeId)
        ? previous.filter((id) => id !== judgeId)
        : [...previous, judgeId]
    )
  }

  const setQueueStatus = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setUploadQueue((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault()
  }

  const handleDrop = (event: DragEvent) => {
    event.preventDefault()
    handleFiles(event.dataTransfer.files)
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = comparisonPdfItems(files, 'add', defaultTeamName)

    if (normalized.length === 0) {
      toast.error('Select PDF files')
      return
    }

    const uniqueToAdd = uniqueQueueAdditions(uploadQueue, normalized)

    if (uniqueToAdd.length === 0) {
      toast.error('These PDFs are already in the queue')
      return
    }

    if (uniqueToAdd.length < normalized.length) {
      toast('Some duplicate PDFs were skipped')
    }

    setUploadQueue((previous) => [...previous, ...uniqueToAdd])
  }

  const updateQueueItem = setQueueStatus

  const removeQueueItem = (id: string) => {
    setUploadQueue((previous) => previous.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setUploadQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleUploadExtraDecks = async () => {
    if (!payload) return

    if (uploadQueue.length === 0) {
      toast.error('Add at least one PDF first')
      return
    }

    if (queueSummary.readyCount === 0) {
      toast.error('Add a submission name before creating')
      return
    }

    setUploadingDecks(true)
    try {
      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < uploadQueue.length; index += 1) {
        const item = uploadQueue[index]

        if (item.status === 'success') {
          continue
        }

        if (!hasResolvedTeamName(item, defaultTeamName)) {
          setQueueStatus(item.id, { status: 'failed', error: 'Submission name is required' })
          continue
        }

        setQueueStatus(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await client.createPdfSubmission(item, index, teamCache, payload.group.group_id, defaultTeamName)
          successCount += 1
          setQueueStatus(item.id, { status: 'success', deckId })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown upload error'
          setQueueStatus(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount > 0) {
        toast.success(`Added ${successCount} PDF${successCount === 1 ? '' : 's'} to this group`)
        await loadGroup(false)
      }
    } finally {
      setUploadingDecks(false)
    }
  }

  return {
    loading,
    runningMode,
    exportingType,
    payload,
    availableJudges,
    selectedJudgeIds,
    uploadQueue,
    defaultTeamName,
    uploadingDecks,
    showAddPdfPanel,
    showJudgePanel,
    showExportPanel,
    previewDeck,
    resultDeck,
    resultDetailsByDeck,
    loadingResultDeckId,
    fileInputRef,
    derived,
    currentJudgeIds,
    judgeSelectionChanged,
    runLocked,
    canRunReady,
    canRetryFailed,
    canRerunAll,
    queueSummary,
    loadGroup,
    handleRun,
    handleExport,
    openDeckResults,
    toggleJudge,
    handleDragOver,
    handleDrop,
    handleFiles,
    updateQueueItem,
    removeQueueItem,
    clearQueue,
    handleUploadExtraDecks,
    setDefaultTeamName,
    setShowAddPdfPanel,
    setShowJudgePanel,
    setShowExportPanel,
    setPreviewDeck,
    setResultDeck,
    setSelectedJudgeIds,
  }
}

export type ComparisonGroupController = ReturnType<typeof useComparisonGroup>
