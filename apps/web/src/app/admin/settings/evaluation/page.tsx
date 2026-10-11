'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/layout/page-state'
import { PageLoader } from '@/components/layout/page-loader'
import { SystemEvaluationSettingsScreen } from '@/components/settings/system-evaluation-settings-screen'
import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type { SystemSettingsTab as Tab, SystemJudgePoolRow as JudgePoolRow } from '@/lib/profiles/system-settings-contracts'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { toast } from 'sonner'

export default function EvaluationSettingsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [tab, setTab] = useState<Tab>('rubric')
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [promptTemplate, setPromptTemplate] = useState('')
  const [guidancePrompt, setGuidancePrompt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)
  const [judgePool, setJudgePool] = useState<JudgePoolRow[]>([])
  const [reviewerEngine, setReviewerEngine] = useState('legacy')

  const [loadError, setLoadError] = useState<string | null>(null)
  const [groupsState, setGroupsState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const settingsGeneration = useRef(0)
  const rubricGeneration = useRef(0)

  const receiveRubricGroups = useCallback(async (response: Response, generation: number) => {
    try {
      if (!response.ok) throw new Error('Failed to load rubric groups')
      const data = await response.json()
      if (!Array.isArray(data.groups)) throw new Error('Invalid rubric group response')
      if (generation !== rubricGeneration.current) return
      setRubricGroups(data.groups)
      setGroupsState('ready')
    } catch {
      if (generation !== rubricGeneration.current) return
      setGroupsState('unavailable')
    }
  }, [])

  const loadRubricGroups = async () => {
    const generation = ++rubricGeneration.current
    setGroupsState('loading')
    try {
      await receiveRubricGroups(await authFetch('/api/rubric-groups'), generation)
    } catch {
      if (generation === rubricGeneration.current) setGroupsState('unavailable')
    }
  }

  const loadSettings = useCallback(async () => {
    const generation = ++settingsGeneration.current
    const groupsGeneration = ++rubricGeneration.current
    setLoading(true)
    setLoadError(null)
    setGroupsState('loading')
    try {
      const [settingsRes, groupsRes] = await Promise.all([
        authFetch('/api/settings/evaluation'),
        authFetch('/api/rubric-groups'),
      ])
      if (!settingsRes.ok) throw new Error('Failed to load settings')
      const data = await settingsRes.json()
      if (!data || !Array.isArray(data.metrics) || !Array.isArray(data.judgePool)) throw new Error('Invalid evaluation settings response')
      if (generation !== settingsGeneration.current) return
      setMetrics(data.metrics)
      setPromptTemplate(data.promptTemplate || '')
      setGuidancePrompt(data.guidancePrompt || '')
      setActiveRubricGroupId(data.activeRubricGroupId || null)
      setJudgePool(data.judgePool)
      setReviewerEngine(data.reviewerEngine || 'legacy')
      await receiveRubricGroups(groupsRes, groupsGeneration)
    } catch (error) {
      if (generation !== settingsGeneration.current) return
      setLoadError(error instanceof Error ? error.message : 'Failed to load settings')
      console.error('Error loading settings:', error)
      toast.error('Failed to load settings')
    } finally {
      if (generation === settingsGeneration.current) setLoading(false)
    }
  }, [receiveRubricGroups])

  useEffect(() => {
    if (authorized) void loadSettings()
    const settingsReads = settingsGeneration
    const groupReads = rubricGeneration
    return () => { settingsReads.current++; groupReads.current++ }
  }, [authorized, loadSettings])

  const callSave = async (payload: Record<string, unknown>, successMsg: string) => {
    setSaving(true)
    try {
      const response = await authFetch('/api/settings/evaluation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to save')
      }
      const data = await response.json().catch(() => null)
      if (data?.judgePool) setJudgePool(data.judgePool)
      if (data?.reviewerEngine) setReviewerEngine(data.reviewerEngine)
      toast.success(successMsg)
    } catch (error) {
      console.error('Error saving:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const saveRubric = async () => {
    const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0)
    if (Math.abs(totalWeight - 100) > 0.01) {
      toast.error('Weights must sum to exactly 100%')
      return
    }
    if (metrics.length === 0) {
      toast.error('At least 1 metric is required')
      return
    }
    if (metrics.length > 15) {
      toast.error('Maximum 15 metrics allowed')
      return
    }
    await callSave({ metrics }, 'Default rubric saved')
  }

  const savePrompts = async () => {
    if (!promptTemplate.includes('{{criteria_list}}')) {
      toast.error('Evaluation prompt must include {{criteria_list}}')
      return
    }
    await callSave({ promptTemplate }, 'Default prompt saved')
  }

  const saveGuidance = async () => {
    await callSave({ guidancePrompt }, 'Guidance saved')
  }

  const saveJudgePool = async () => {
    await callSave({
      judgePool: judgePool.map((judge, index) => ({
        judge_id: judge.judge_id,
        status: judge.status === 'archived' ? 'archived' : 'active',
        is_default_pool: Boolean(judge.is_default_pool),
        display_order: judge.display_order ?? index + 1,
      })),
    }, 'Judge pool saved')
  }

  const resetToDefaults = async () => {
    if (!confirm('Reset all settings to system defaults? This will overwrite your customizations.')) return
    setSaving(true)
    try {
      const response = await authFetch('/api/settings/evaluation/reset', { method: 'POST' })
      if (!response.ok) throw new Error('Failed to reset')
      const data = await response.json()
      setMetrics(data.metrics || [])
      setPromptTemplate(data.promptTemplate || '')
      setGuidancePrompt(data.guidancePrompt || '')
      setActiveRubricGroupId(null)
      setRubricGroups((prev) => prev.map((g) => ({ ...g, is_active: false })))
      toast.success('Settings reset to defaults')
    } catch (error) {
      console.error('Error resetting:', error)
      toast.error('Failed to reset settings')
    } finally {
      setSaving(false)
    }
  }

  const addMetric = () => {
    const newMetric: EvaluationMetric = {
      id: `metric_${Date.now()}`,
      name: 'New Metric',
      description: 'Description of this evaluation criterion',
      weight: 0,
      order: metrics.length + 1,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
    }
    setMetrics([...metrics, newMetric])
  }

  const updateMetric = (index: number, updated: EvaluationMetric) => {
    const newMetrics = [...metrics]
    newMetrics[index] = updated
    setMetrics(newMetrics)
  }

  const deleteMetric = (index: number) => {
    if (metrics.length === 1) {
      toast.error('Cannot delete the last metric')
      return
    }
    if (confirm('Delete this metric?')) {
      const newMetrics = metrics.filter((_, i) => i !== index)
      newMetrics.forEach((m, i) => { m.order = i + 1 })
      setMetrics(newMetrics)
    }
  }

  const updateJudgePoolRow = (judgeId: string, updates: Partial<JudgePoolRow>) => {
    setJudgePool((current) => current.map((judge) =>
      judge.judge_id === judgeId ? { ...judge, ...updates } : judge
    ))
  }

  const moveMetric = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === metrics.length - 1)) return
    const newMetrics = [...metrics]
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    ;[newMetrics[index], newMetrics[targetIndex]] = [newMetrics[targetIndex], newMetrics[index]]
    newMetrics.forEach((m, i) => { m.order = i + 1 })
    setMetrics(newMetrics)
  }

  if (checking) return <PageLoader label="Opening settings" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading settings" />

  if (loadError) return <PageState kind="error" title="System settings unavailable" description={loadError}
    action={<Button type="button" variant="outline" onClick={() => void loadSettings()}>Retry settings</Button>} />

  return <SystemEvaluationSettingsScreen tab={tab} metrics={metrics} promptTemplate={promptTemplate} guidancePrompt={guidancePrompt}
    saving={saving} rubricGroups={rubricGroups} activeRubricGroupId={activeRubricGroupId} judgePool={judgePool}
    reviewerEngine={reviewerEngine} groupsState={groupsState} onTabChange={setTab} onMetricsChange={setMetrics}
    onPromptChange={setPromptTemplate} onGuidanceChange={setGuidancePrompt} onGroupsChange={setRubricGroups}
    onActiveGroupChange={(groupId, newMetrics) => { setActiveRubricGroupId(groupId); setMetrics(newMetrics) }}
    onAddMetric={addMetric} onUpdateMetric={updateMetric} onDeleteMetric={deleteMetric} onMoveMetric={moveMetric}
    onJudgePoolRowChange={updateJudgePoolRow} onSaveRubric={saveRubric} onSavePrompts={savePrompts}
    onSaveGuidance={saveGuidance} onSaveJudgePool={saveJudgePool} onReset={resetToDefaults} onRetryGroups={() => void loadRubricGroups()} />
}
