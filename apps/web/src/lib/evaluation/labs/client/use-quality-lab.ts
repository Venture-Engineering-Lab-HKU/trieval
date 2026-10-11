'use client'

import { useMemo, useState } from 'react'

import { toast } from 'sonner'

import { MANUAL_TEST_FIXTURES, runManualArchitectureTest } from '@/lib/evaluation-agent/manual-architecture-test'

import { LiveCalibratedResult } from '@/lib/evaluation/labs/quality-lab-model'
export function useQualityLab() {
  const [draft, setDraft] = useState(MANUAL_TEST_FIXTURES[0].text)
  const [selectedFixtureId, setSelectedFixtureId] = useState(MANUAL_TEST_FIXTURES[0].id)
  const [runText, setRunText] = useState(MANUAL_TEST_FIXTURES[0].text)
  const [liveStatus, setLiveStatus] = useState<'idle' | 'running' | 'ready' | 'error'>('idle')
  const [liveResult, setLiveResult] = useState<LiveCalibratedResult | null>(null)
  const [liveError, setLiveError] = useState('')

  const result = useMemo(() => runManualArchitectureTest(runText), [runText])

  const runTest = () => {
    const nextText = draft.trim()
    if (!nextText) {
      toast.error('Paste text before running the lab')
      return
    }
    setRunText(nextText)
    setSelectedFixtureId('')
  }

  const runLiveCalibrated = async () => {
    const nextText = draft.trim()
    if (nextText.length < 80) {
      toast.error('Paste at least 80 characters before running live calibrated judges')
      return
    }

    setLiveStatus('running')
    setLiveError('')
    setLiveResult(null)

    try {
      const response = await fetch('/api/dev/calibrated-evaluation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: nextText,
          provider: 'openai-gpt-oss-120b',
          judge_count: 4,
        }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Live calibrated evaluation failed')
      setLiveResult(payload as LiveCalibratedResult)
      setLiveStatus('ready')
      setRunText(nextText)
      setSelectedFixtureId('')
    } catch (error) {
      setLiveError(error instanceof Error ? error.message : 'Live calibrated evaluation failed')
      setLiveStatus('error')
    }
  }

  const loadFixture = (fixtureId: string) => {
    const fixture = MANUAL_TEST_FIXTURES.find((item) => item.id === fixtureId)
    if (!fixture) return
    setDraft(fixture.text)
    setRunText(fixture.text)
    setSelectedFixtureId(fixture.id)
  }

  const reset = () => {
    loadFixture(MANUAL_TEST_FIXTURES[0].id)
  }

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2))
      toast.success('Result JSON copied')
    } catch {
      toast.error('Could not copy JSON')
    }
  }

  return { draft, setDraft, selectedFixtureId, liveStatus, liveResult, liveError, result, runTest, runLiveCalibrated, loadFixture, reset, copyJson }
}
