'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import type { FormEvent } from 'react'
import { toast } from 'sonner'
import type { LLMProvider } from '@/lib/types'
import { getNextVersionName } from '@/lib/versions/version-format'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type { EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import { toEvaluationResultsReport } from '@/lib/evaluation/reports/admin-read'
import type { DeckWithTeam, EvaluationProfileOption, AssignmentWithJudgeLite } from './contracts'
import { SYSTEM_PROFILE_ID, SYSTEM_PROFILE_OPTION } from './config'
import type { AdminResultsClient } from './client'
import { adminResultsClient } from './browser-client'
import { downloadAdminResultsCsv } from './download'

type Props = {
  deckId: string
  authorized: boolean
  autoGenerateRequested: boolean
  navigate: (url: string) => void
  client?: AdminResultsClient
}

export function useAdminResults({ deckId, authorized, autoGenerateRequested, navigate, client = adminResultsClient }: Props) {
  const autoGenerateTriggeredRef = useRef(false)
  const defaultProviderLoadedRef = useRef(false)
  const versionInputRef = useRef<HTMLInputElement>(null)

  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [versions, setVersions] = useState<BranchPayload[]>([])
  const [evaluations, setEvaluations] = useState<EvaluationWithJudge[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [reEvaluating, setReEvaluating] = useState(false)
  const [showReEvaluation, setShowReEvaluation] = useState(false)
  const [evaluationProfiles, setEvaluationProfiles] = useState<EvaluationProfileOption[]>([SYSTEM_PROFILE_OPTION])
  const [selectedReEvaluationProfileId, setSelectedReEvaluationProfileId] = useState(SYSTEM_PROFILE_ID)
  const [reuseReEvaluationJudges, setReuseReEvaluationJudges] = useState(true)
  const [addingVersion, setAddingVersion] = useState(false)
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>('deepseek')
  const [assignmentCount, setAssignmentCount] = useState(0)
  const [pendingAiAssignmentCount, setPendingAiAssignmentCount] = useState(0)
  const [failedAssignments, setFailedAssignments] = useState<AssignmentWithJudgeLite[]>([])
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showVersionsPanel, setShowVersionsPanel] = useState(false)
  const [showAddVersion, setShowAddVersion] = useState(false)
  const [showRawData, setShowRawData] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchNotes, setBranchNotes] = useState('')
  const [branchFile, setBranchFile] = useState<File | null>(null)

  const selectedEvaluation = useMemo(
    () => evaluations.find((e) => e.evaluation_id === selectedEvaluationId) || evaluations[0] || null,
    [evaluations, selectedEvaluationId]
  )
  const currentReportProfileId = selectedEvaluation?.evaluation_profile_id || SYSTEM_PROFILE_ID

  const selectedBranch = useMemo(
    () => versions.find((version) => version.branch_id === deck?.deck_id) || versions[0] || null,
    [deck?.deck_id, versions]
  )

  const resultReports = useMemo(() => {
    return evaluations.map(toEvaluationResultsReport)
  }, [evaluations])

  const fetchResults = useCallback(async () => {
    try {
      await client.loadResults(deckId, {
        deck: setDeck,
        versions: setVersions,
        profiles: setEvaluationProfiles,
        evaluations: setEvaluations,
        assignments: summary => {
          setAssignmentCount(summary.assignmentCount)
          setPendingAiAssignmentCount(summary.pendingAiAssignmentCount)
          setFailedAssignments(summary.failedAssignments)
        },
      })
    } catch (error) {
      console.error('Error fetching results:', error)
    } finally {
      setLoading(false)
    }
  }, [deckId, client])

  useEffect(() => {
    if (!authorized) return
    fetchResults()
  }, [authorized, fetchResults])

  useEffect(() => {
    if (!authorized) return
    if (deck?.status === 'evaluating') {
      const id = setInterval(() => { fetchResults() }, 3000)
      return () => clearInterval(id)
    }
  }, [authorized, deck?.status, fetchResults])

  useEffect(() => {
    if (!authorized || defaultProviderLoadedRef.current) return
    const load = async () => {
      try {
        const provider = await client.loadDefaultProvider()
        if (provider) setSelectedLLMProvider(provider)
      } catch { /* use default */ } finally {
        defaultProviderLoadedRef.current = true
      }
    }
    void load()
  }, [authorized, client])

  useEffect(() => {
    if (!authorized || !autoGenerateRequested || !deck || loading || generating) return
    if (autoGenerateTriggeredRef.current) return
    if (deck.status === 'assigned' && pendingAiAssignmentCount > 0) {
      autoGenerateTriggeredRef.current = true
      void handleGenerateEvaluations()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateRequested, authorized, deck, generating, loading, pendingAiAssignmentCount])

  const handleGenerateEvaluations = async () => {
    if (!deck) return
    setGenerating(true)
    try {
      await client.generate(deck.deck_id, selectedLLMProvider)
      await fetchResults()
    } catch (error) {
      console.error('Error generating evaluations:', error)
    } finally {
      setGenerating(false)
    }
  }

  const openReEvaluationModal = () => {
    const availableProfileId = evaluationProfiles.some((profile) => profile.profile_id === currentReportProfileId)
      ? currentReportProfileId
      : SYSTEM_PROFILE_ID
    setSelectedReEvaluationProfileId(availableProfileId)
    setReuseReEvaluationJudges(true)
    setShowReEvaluation(true)
  }

  const selectReEvaluationProfile = (profileId: string) => {
    setSelectedReEvaluationProfileId(profileId)
    if (profileId !== currentReportProfileId) setReuseReEvaluationJudges(false)
  }

  const handleReEvaluate = async () => {
    if (!deck) return
    setReEvaluating(true)
    try {
      const payload = await client.reEvaluate(deck.deck_id, selectedLLMProvider, {
        profileId: selectedReEvaluationProfileId,
        depth: 'detailed',
        useSameJudges: reuseReEvaluationJudges,
      })
      setShowReEvaluation(false)
      toast.success(payload.message || 'Re-evaluation started')
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error re-evaluating:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to re-evaluate')
    } finally {
      setReEvaluating(false)
    }
  }

  const handleResumeFailedEvaluations = async () => {
    if (!deck || failedAssignments.length === 0) return
    setReEvaluating(true)
    try {
      await client.resumeFailed(deck.deck_id, selectedLLMProvider)
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error resuming failed evaluations:', error)
    } finally {
      setReEvaluating(false)
    }
  }

  const exportToCSV = () => {
    if (evaluations.length === 0 || !deck) return
    downloadAdminResultsCsv(deck, evaluations)
  }

  const resetVersionForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchFile(null)
    if (versionInputRef.current) versionInputRef.current.value = ''
  }

  const openAddVersionModal = () => {
    setBranchName(getNextVersionName(versions.length))
    setBranchNotes('')
    setBranchFile(null)
    if (versionInputRef.current) versionInputRef.current.value = ''
    setShowAddVersion(true)
  }

  const handleAddVersion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!deck) return
    if (!branchName.trim()) {
      toast.error('Name this version')
      return
    }
    if (!branchFile) {
      toast.error('Choose a PDF, PowerPoint (.pptx) or image file')
      return
    }

    setAddingVersion(true)
    try {
      const payload = await client.createVersion(deck, { name: branchName, notes: branchNotes, file: branchFile })

      resetVersionForm()
      setShowAddVersion(false)
      toast.success('Version created')
      navigate(`/admin/decks/${payload.version_id}/results`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create version')
    } finally {
      setAddingVersion(false)
    }
  }

  return {
    deck,
    versions,
    evaluations,
    loading,
    generating,
    reEvaluating,
    showReEvaluation,
    evaluationProfiles,
    selectedReEvaluationProfileId,
    reuseReEvaluationJudges,
    addingVersion,
    selectedLLMProvider,
    assignmentCount,
    pendingAiAssignmentCount,
    failedAssignments,
    selectedEvaluationId,
    showDeckPanel,
    showVersionsPanel,
    showAddVersion,
    showRawData,
    showExport,
    branchName,
    branchNotes,
    branchFile,
    selectedEvaluation,
    currentReportProfileId,
    selectedBranch,
    resultReports,
    versionInputRef,
    fetchResults,
    handleGenerateEvaluations,
    openReEvaluationModal,
    handleReEvaluate,
    handleResumeFailedEvaluations,
    exportToCSV,
    openAddVersionModal,
    handleAddVersion,
    setBranchName,
    setBranchNotes,
    setBranchFile,
    setShowAddVersion,
    setSelectedEvaluationId,
    setShowDeckPanel,
    setShowVersionsPanel,
    setShowRawData,
    setShowExport,
    setShowReEvaluation,
    setSelectedReEvaluationProfileId: selectReEvaluationProfile,
    setReuseReEvaluationJudges,
  }
}

export type AdminResultsController = ReturnType<typeof useAdminResults>
