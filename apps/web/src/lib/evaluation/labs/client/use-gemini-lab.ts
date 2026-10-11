'use client'

import { ChangeEvent, useMemo, useState } from 'react'

import { toast } from 'sonner'

import { authFetch } from '@/lib/api-client'

import { JudgeOption, ReviewRow, LabResult, RUBRICS, JUDGES, DEFAULT_GEMINI_MODEL, judgeMeta, judgeDisplayName } from '@/lib/evaluation/labs/gemini-lab-model'
export function useGeminiLab() {
  const [file, setFile] = useState<File | null>(null)
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL)
  const [runMode, setRunMode] = useState<'fast' | 'full'>('fast')
  const [selectedRubrics, setSelectedRubrics] = useState<string[]>(RUBRICS.map((rubric) => rubric.id))
  const [selectedJudges, setSelectedJudges] = useState<string[]>(JUDGES.map((judge) => judge.id))
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<LabResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeJudgeId, setActiveJudgeId] = useState<string | null>(null)

  const plannedCells = selectedRubrics.length * selectedJudges.length
  const judgeGroups = useMemo(() => {
    if (!result) return []
    const groups = new Map<string, ReviewRow[]>()
    for (const row of result.rows) {
      if (!groups.has(row.judge_id)) groups.set(row.judge_id, [])
      groups.get(row.judge_id)?.push(row)
    }
    return [...groups.entries()].map(([judgeId, rows]) => ({
      judgeId,
      judgeName: rows[0]?.judge_name || (judgeMeta(judgeId) ? judgeDisplayName(judgeMeta(judgeId) as JudgeOption) : judgeId),
      rows: [...rows].sort((left, right) => RUBRICS.findIndex((rubric) => rubric.id === left.rubric_id) - RUBRICS.findIndex((rubric) => rubric.id === right.rubric_id)),
    }))
  }, [result])
  const effectiveActiveJudgeId = activeJudgeId || judgeGroups[0]?.judgeId || null
  const activeJudgeGroup = judgeGroups.find((group) => group.judgeId === effectiveActiveJudgeId) || null

  const toggleRubric = (rubricId: string) => {
    setSelectedRubrics((current) =>
      current.includes(rubricId)
        ? current.filter((id) => id !== rubricId)
        : [...current, rubricId]
    )
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudges((current) =>
      current.includes(judgeId)
        ? current.filter((id) => id !== judgeId)
        : [...current, judgeId]
    )
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] || null)
    setResult(null)
    setError(null)
  }

  const selectFullPanel = () => {
    setSelectedRubrics(RUBRICS.map((rubric) => rubric.id))
    setSelectedJudges(JUDGES.map((judge) => judge.id))
  }

  const selectFastCheck = () => {
    setSelectedRubrics(['investor_readiness', 'narrative_emotion', 'visual_deck_quality'])
    setSelectedJudges(['LIVE_EARLY_VISION', 'LIVE_FINANCIAL_RISK', 'LIVE_DESIGN_STORY'])
  }

  const runLab = async () => {
    if (!file) {
      toast.error('Choose a PDF first')
      return
    }
    if (selectedRubrics.length === 0 || selectedJudges.length === 0) {
      toast.error('Select at least one rubric and one judge')
      return
    }

    setRunning(true)
    setError(null)
    setResult(null)

    const formData = new FormData()
    formData.append('file', file)
    formData.append('model', model.trim() || DEFAULT_GEMINI_MODEL)
    formData.append('run_mode', runMode)
    formData.append('rubric_ids', JSON.stringify(selectedRubrics))
    formData.append('judge_ids', JSON.stringify(selectedJudges))

    try {
      const response = await authFetch('/api/dev/gemini-direct-pdf-lab', {
        method: 'POST',
        body: formData,
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || `Request failed with ${response.status}`)
      }
      setResult(payload as LabResult)
      const firstJudgeId = (payload as LabResult).rows[0]?.judge_id || null
      setActiveJudgeId(firstJudgeId)
      toast.success('Gemini PDF lab finished')
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Gemini PDF lab failed'
      setError(message)
      toast.error(message)
    } finally {
      setRunning(false)
    }
  }

  return { file, model, setModel, runMode, setRunMode, selectedRubrics, selectedJudges, running, result, setResult, error, plannedCells, judgeGroups, effectiveActiveJudgeId, activeJudgeGroup, setActiveJudgeId, toggleRubric, toggleJudge, handleFileChange, selectFullPanel, selectFastCheck, runLab }
}
