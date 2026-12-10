'use client'

import { ChangeEvent, useEffect, useState } from 'react'

import { toast } from 'sonner'

import { authFetch } from '@/lib/api-client'

import {
  FACT_JUDGE_LAB_DEFAULT_MIN_TEXT,
  FACT_JUDGE_LAB_DEFAULT_PDF_BYTES,
  FACT_JUDGE_LAB_DEFAULT_RUNS,
  FACT_JUDGE_LAB_ENDPOINT,
  formatMegabytes,
  plannedCalls,
  type FactJudgeLabConfig,
  type FactJudgeLabResult,
} from '@/lib/evaluation/labs/fact-judge-lab-model'

export type FactJudgeLabInputMode = 'pdf' | 'text'

async function readJson(response: Response) {
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || `Request failed with ${response.status}`)
  return payload
}

export function useFactJudgeLab({ enabled }: { enabled: boolean }) {
  const [mode, setMode] = useState<FactJudgeLabInputMode>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [deckName, setDeckName] = useState('')
  const [runs, setRuns] = useState(FACT_JUDGE_LAB_DEFAULT_RUNS)
  const [config, setConfig] = useState<FactJudgeLabConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<FactJudgeLabResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Read-only setup check: which server keys are present. Never starts a run.
  useEffect(() => {
    if (!enabled) return
    let active = true
    authFetch(FACT_JUDGE_LAB_ENDPOINT, { cache: 'no-store' })
      .then(readJson)
      .then((payload) => {
        if (!active) return
        setConfig(payload as FactJudgeLabConfig)
        setConfigError(null)
      })
      .catch((requestError) => {
        if (active) setConfigError(requestError instanceof Error ? requestError.message : 'Could not load the lab setup')
      })
    return () => {
      active = false
    }
  }, [enabled])

  const maxPdfBytes = config?.maxPdfBytes ?? FACT_JUDGE_LAB_DEFAULT_PDF_BYTES
  const minTextCharacters = config?.minTextCharacters ?? FACT_JUDGE_LAB_DEFAULT_MIN_TEXT
  const missingKeys = config ? config.readers.filter((reader) => !reader.configured).map((reader) => reader.envKey) : []
  const callCount = plannedCalls(config?.readers.length ?? 2, runs, Boolean(config?.tieBreaker?.configured), Boolean(config?.recommendationWriter))
  const inputReady = mode === 'pdf' ? Boolean(file) : text.trim().length >= minTextCharacters
  const canRun = Boolean(config) && missingKeys.length === 0 && inputReady && !running

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] || null
    if (next && next.size > maxPdfBytes) {
      toast.error(`This PDF is ${formatMegabytes(next.size)}. The lab takes up to ${formatMegabytes(maxPdfBytes)}; paste the text instead.`)
      setFile(null)
      return
    }
    setFile(next)
    setResult(null)
    setError(null)
  }

  const changeMode = (next: FactJudgeLabInputMode) => {
    setMode(next)
    setError(null)
  }

  const runLab = async () => {
    if (running) return
    if (mode === 'pdf' && !file) {
      toast.error('Choose a PDF first')
      return
    }
    if (mode === 'text' && text.trim().length < minTextCharacters) {
      toast.error(`Paste at least ${minTextCharacters} characters of deck text`)
      return
    }
    if (missingKeys.length) {
      toast.error(`Set ${missingKeys.join(' and ')} on the server first`)
      return
    }

    const formData = new FormData()
    if (mode === 'pdf' && file) {
      formData.append('file', file)
    } else {
      formData.append('text', text.trim())
      formData.append('name', deckName.trim())
    }
    formData.append('runs', String(runs))

    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const response = await authFetch(FACT_JUDGE_LAB_ENDPOINT, { method: 'POST', body: formData })
      setResult(await readJson(response) as FactJudgeLabResult)
      toast.success('Fact sheet ready')
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'The fact-sheet run failed'
      setError(message)
      toast.error(message)
    } finally {
      setRunning(false)
    }
  }

  const clear = () => {
    setResult(null)
    setError(null)
  }

  const copyJson = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2))
      toast.success('Result JSON copied')
    } catch {
      toast.error('Could not copy JSON')
    }
  }

  return {
    mode,
    changeMode,
    file,
    handleFileChange,
    text,
    setText,
    deckName,
    setDeckName,
    runs,
    setRuns,
    config,
    configError,
    missingKeys,
    maxPdfBytes,
    minTextCharacters,
    callCount,
    canRun,
    running,
    result,
    error,
    runLab,
    clear,
    copyJson,
  }
}
