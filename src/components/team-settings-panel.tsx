'use client'

import { useEffect, useState } from 'react'
import { CalendarClock, Copy, FileText, Loader2, Plus, RotateCcw, Save, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MetricCard } from '@/components/metric-card'
import { RubricJsonImporter } from '@/components/rubric-json-importer'
import { RubricGroupSelector } from '@/components/rubric-group-selector'
import { WeightValidator } from '@/components/weight-validator'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric, RubricGroup } from '@/lib/types'

export type TeamSettingsTab = 'workflow' | 'rubric' | 'prompt'

export type TeamSettingsCohort = {
  cohort_id: string
  name: string
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | string | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | string | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

type RubricCopySource = {
  cohort_id: string
  name: string
}

export function TeamSettingsPanel({
  cohort,
  onCohortUpdate,
  activeTab,
  onActiveTabChange,
  hideTabs = false,
}: {
  cohort: TeamSettingsCohort | null
  onCohortUpdate?: (cohort: TeamSettingsCohort) => void
  activeTab?: TeamSettingsTab
  onActiveTabChange?: (tab: TeamSettingsTab) => void
  hideTabs?: boolean
}) {
  const [tab, setTab] = useState<TeamSettingsTab>('workflow')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copyingRubric, setCopyingRubric] = useState(false)
  const [source, setSource] = useState<'cohort' | 'system'>('system')
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)
  const [rubricCopySources, setRubricCopySources] = useState<RubricCopySource[]>([])
  const [copySourceCohortId, setCopySourceCohortId] = useState('')
  const [promptTemplate, setPromptTemplate] = useState('')
  const [visualPromptTemplate, setVisualPromptTemplate] = useState('')
  const [guidancePrompt, setGuidancePrompt] = useState('')
  const [evaluationModePolicy, setEvaluationModePolicy] = useState<'entrepreneur_choice' | 'locked'>('entrepreneur_choice')
  const [lockedEvaluationMode, setLockedEvaluationMode] = useState<'ai' | 'human' | 'hybrid'>('ai')
  const [submissionOpensAt, setSubmissionOpensAt] = useState('')
  const [submissionClosesAt, setSubmissionClosesAt] = useState('')
  const selectedTab = activeTab ?? tab

  const selectTab = (nextTab: TeamSettingsTab) => {
    if (!activeTab) setTab(nextTab)
    onActiveTabChange?.(nextTab)
  }

  useEffect(() => {
    if (!cohort) return
    setEvaluationModePolicy(cohort.evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice')
    setLockedEvaluationMode(
      ['ai', 'human', 'hybrid'].includes(cohort.locked_evaluation_mode ?? '')
        ? cohort.locked_evaluation_mode as 'ai' | 'human' | 'hybrid'
        : 'ai'
    )
    setSubmissionOpensAt(cohort.submission_opens_at ? cohort.submission_opens_at.slice(0, 16) : '')
    setSubmissionClosesAt(cohort.submission_closes_at ? cohort.submission_closes_at.slice(0, 16) : '')
  }, [cohort])

  useEffect(() => {
    if (!cohort) {
      setMetrics([])
      setRubricGroups([])
      setActiveRubricGroupId(null)
      setRubricCopySources([])
      setCopySourceCohortId('')
      setPromptTemplate('')
      setVisualPromptTemplate('')
      setGuidancePrompt('')
      return
    }

    const loadSettings = async () => {
      setLoading(true)
      try {
        const [settingsRes, groupsRes, cohortsRes] = await Promise.all([
          authFetch(`/api/cohorts/${cohort.cohort_id}/settings`),
          authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`),
          authFetch('/api/cohorts?status=active'),
        ])

        if (!settingsRes.ok) throw new Error('Failed to load team settings')
        const { settings } = await settingsRes.json()
        setSource(settings._source ?? 'system')
        setMetrics(settings.evaluation_metrics ?? [])
        setPromptTemplate(settings.evaluation_prompt_template ?? '')
        setVisualPromptTemplate(settings.visual_analysis_prompt_template ?? '')
        setGuidancePrompt(settings.guidance_prompt ?? '')

        if (groupsRes.ok) {
          const { groups } = await groupsRes.json()
          const teamGroups = (groups ?? []).map((group: RubricGroup) => ({
            ...group,
            is_active: group.group_id === (settings.active_rubric_group_id ?? null),
          }))
          setRubricGroups(teamGroups)
          setActiveRubricGroupId(
            teamGroups.some((group: RubricGroup) => group.group_id === settings.active_rubric_group_id)
              ? settings.active_rubric_group_id
              : null
          )
        } else {
          setRubricGroups([])
          setActiveRubricGroupId(null)
        }

        if (cohortsRes.ok) {
          const { cohorts } = await cohortsRes.json()
          const sources = ((cohorts ?? []) as RubricCopySource[])
            .filter((item) => item.cohort_id && item.cohort_id !== cohort.cohort_id)
            .map((item) => ({ cohort_id: item.cohort_id, name: item.name }))
          setRubricCopySources(sources)
          setCopySourceCohortId((current) =>
            sources.some((item) => item.cohort_id === current) ? current : ''
          )
        } else {
          setRubricCopySources([])
          setCopySourceCohortId('')
        }
      } catch (error) {
        console.error(error)
        toast.error(error instanceof Error ? error.message : 'Failed to load team settings')
      } finally {
        setLoading(false)
      }
    }

    void loadSettings()
  }, [cohort])

  const saveWorkflow = async () => {
    if (!cohort) return
    setSaving(true)
    try {
      const nextWorkflow = {
        evaluation_mode_policy: evaluationModePolicy,
        locked_evaluation_mode: evaluationModePolicy === 'locked' ? lockedEvaluationMode : null,
        submission_opens_at: submissionOpensAt ? new Date(submissionOpensAt).toISOString() : null,
        submission_closes_at: submissionClosesAt ? new Date(submissionClosesAt).toISOString() : null,
      }
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextWorkflow),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to save workflow settings')
      onCohortUpdate?.({ ...cohort, ...nextWorkflow })
      toast.success('Workflow settings saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save workflow settings')
    } finally {
      setSaving(false)
    }
  }

  const saveRubric = async () => {
    if (!cohort) return
    const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0)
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

    setSaving(true)
    try {
      const activeGroup = rubricGroups.find((group) => group.group_id === activeRubricGroupId)
      let nextActiveGroupId = activeGroup?.cohort_id === cohort.cohort_id ? activeGroup.group_id : null
      let nextGroups = rubricGroups

      if (nextActiveGroupId) {
        const updateRes = await authFetch(`/api/rubric-groups/${nextActiveGroupId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ metrics }),
        })
        const payload = await updateRes.json().catch(() => ({}))
        if (!updateRes.ok) throw new Error(payload.error || 'Failed to update team rubric')
        nextGroups = rubricGroups.map((item) =>
          item.group_id === payload.group.group_id ? { ...payload.group, is_active: true } : { ...item, is_active: false }
        )
      } else {
        const createRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${cohort.name} rubric ${new Date().toISOString()}`,
            description: 'Team-owned scoring rubric',
            metrics,
            rejection_reasons: [],
          }),
        })
        const payload = await createRes.json().catch(() => ({}))
        if (!createRes.ok) throw new Error(payload.error || 'Failed to create team rubric')
        nextActiveGroupId = payload.group.group_id
        nextGroups = [
          ...rubricGroups.map((item) => ({ ...item, is_active: false })),
          { ...payload.group, is_active: true },
        ]
      }

      const settingsRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: metrics,
          active_rubric_group_id: nextActiveGroupId,
        }),
      })
      const settingsPayload = await settingsRes.json().catch(() => ({}))
      if (!settingsRes.ok) throw new Error(settingsPayload.error || 'Failed to save team rubric settings')

      setRubricGroups(nextGroups)
      setActiveRubricGroupId(nextActiveGroupId)
      setSource('cohort')
      toast.success('Team rubric saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save team rubric')
    } finally {
      setSaving(false)
    }
  }

  const savePrompt = async () => {
    if (!cohort) return
    if (!promptTemplate.includes('{{criteria_list}}')) {
      toast.error('Evaluation prompt must include {{criteria_list}}')
      return
    }
    if (visualPromptTemplate && !visualPromptTemplate.includes('{{deck_content}}')) {
      toast.error('Visual prompt must include {{deck_content}}')
      return
    }

    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_prompt_template: promptTemplate,
          visual_analysis_prompt_template: visualPromptTemplate,
          guidance_prompt: guidancePrompt,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to save team prompt')
      setSource('cohort')
      toast.success('Team prompt saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save team prompt')
    } finally {
      setSaving(false)
    }
  }

  const resetRubric = async () => {
    if (!cohort) return
    if (!confirm('Reset this team rubric to the system default? Workflow settings will stay unchanged.')) return
    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: null,
          active_rubric_group_id: null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Reset failed')
      setSource('system')
      setRubricGroups((current) => current.map((group) => ({ ...group, is_active: false })))
      setActiveRubricGroupId(null)
      toast.success('Team rubric reset to system default')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to reset team rubric')
    } finally {
      setSaving(false)
    }
  }

  const copyRubricFromTeam = async () => {
    if (!cohort || !copySourceCohortId) return
    const sourceTeam = rubricCopySources.find((item) => item.cohort_id === copySourceCohortId)
    setCopyingRubric(true)
    try {
      const sourceRes = await authFetch(`/api/cohorts/${copySourceCohortId}/settings`)
      const sourcePayload = await sourceRes.json().catch(() => ({}))
      if (!sourceRes.ok) throw new Error(sourcePayload.error || 'Failed to load source team rubric')

      const sourceSettings = sourcePayload.settings as {
        evaluation_metrics?: EvaluationMetric[] | null
        active_rubric_group_id?: string | null
      } | undefined
      const copiedMetrics = sourceSettings?.evaluation_metrics
      if (!Array.isArray(copiedMetrics) || copiedMetrics.length === 0) {
        throw new Error('Source team does not have a rubric to copy')
      }

      const sourceGroups = Array.isArray(sourcePayload.rubricGroups)
        ? sourcePayload.rubricGroups as RubricGroup[]
        : []
      const sourceGroup = sourceGroups.find((group) => group.group_id === sourceSettings?.active_rubric_group_id)

      const createRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${sourceTeam?.name || 'Team'} rubric copy ${new Date().toISOString()}`,
          description: `Copied from ${sourceTeam?.name || 'another team'}`,
          metrics: copiedMetrics,
          rejection_reasons: sourceGroup?.rejection_reasons || [],
        }),
      })
      const createPayload = await createRes.json().catch(() => ({}))
      if (!createRes.ok) throw new Error(createPayload.error || 'Failed to copy team rubric')

      const copiedGroup = createPayload.group as RubricGroup
      const settingsRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: copiedMetrics,
          active_rubric_group_id: copiedGroup.group_id,
        }),
      })
      const settingsPayload = await settingsRes.json().catch(() => ({}))
      if (!settingsRes.ok) throw new Error(settingsPayload.error || 'Failed to activate copied rubric')

      setMetrics(copiedMetrics)
      setRubricGroups((current) => [
        ...current.map((group) => ({ ...group, is_active: false })),
        { ...copiedGroup, is_active: true },
      ])
      setActiveRubricGroupId(copiedGroup.group_id)
      setSource('cohort')
      toast.success(`Copied rubric from ${sourceTeam?.name || 'team'}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to copy team rubric')
    } finally {
      setCopyingRubric(false)
    }
  }

  const addMetric = () => {
    setMetrics((current) => [
      ...current,
      {
        id: `metric_${Date.now()}`,
        name: 'New Metric',
        description: 'Description of this evaluation criterion',
        weight: 0,
        order: current.length + 1,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      },
    ])
  }

  const updateMetric = (index: number, updated: EvaluationMetric) => {
    const next = [...metrics]
    next[index] = updated
    setMetrics(next)
  }

  const deleteMetric = (index: number) => {
    if (metrics.length === 1) {
      toast.error('Cannot delete the last metric')
      return
    }
    if (!confirm('Delete this metric?')) return
    const next = metrics.filter((_, itemIndex) => itemIndex !== index)
    next.forEach((metric, itemIndex) => {
      metric.order = itemIndex + 1
    })
    setMetrics(next)
  }

  const moveMetric = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === metrics.length - 1)) return
    const next = [...metrics]
    const target = direction === 'up' ? index - 1 : index + 1
    ;[next[index], next[target]] = [next[target], next[index]]
    next.forEach((metric, itemIndex) => {
      metric.order = itemIndex + 1
    })
    setMetrics(next)
  }

  if (!cohort) {
    return (
      <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-8 text-center">
        <h3 className="text-lg font-black">No team selected</h3>
        <p className="mt-2 text-sm font-semibold text-[#454745]">
          Create or select a team before configuring workflow and rubric settings.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {!hideTabs ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="inline-flex w-fit rounded-full border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-1">
            <button
              type="button"
              onClick={() => selectTab('workflow')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'workflow' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <CalendarClock className="size-4" />
              Workflow
            </button>
            <button
              type="button"
              onClick={() => selectTab('rubric')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'rubric' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <SlidersHorizontal className="size-4" />
              Team rubric
            </button>
            <button
              type="button"
              onClick={() => selectTab('prompt')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'prompt' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <FileText className="size-4" />
              Prompt
            </button>
          </div>
          <span className="w-fit rounded-full border border-[rgba(14,15,12,0.10)] bg-white px-3 py-1.5 text-xs font-black text-[#454745]">
            {source === 'cohort' ? 'Team rubric active' : 'Using system rubric'}
          </span>
        </div>
      ) : null}

      {loading ? (
        <div className="flex min-h-40 items-center justify-center rounded-[22px] bg-[#fbfcf8]">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : selectedTab === 'workflow' ? (
        <div className="space-y-5">
          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Evaluation mode</h3>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Lock all submissions to one mode, or let entrepreneurs choose during submission.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setEvaluationModePolicy('entrepreneur_choice')}
                className={`rounded-[18px] border p-4 text-left font-black transition ${
                  evaluationModePolicy === 'entrepreneur_choice'
                    ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                    : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:border-[#9fe870]'
                }`}
              >
                Entrepreneur chooses
              </button>
              <button
                type="button"
                onClick={() => setEvaluationModePolicy('locked')}
                className={`rounded-[18px] border p-4 text-left font-black transition ${
                  evaluationModePolicy === 'locked'
                    ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                    : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:border-[#9fe870]'
                }`}
              >
                Lock to one mode
              </button>
            </div>

            {evaluationModePolicy === 'locked' ? (
              <div className="mt-4 max-w-sm">
                <Select value={lockedEvaluationMode} onValueChange={(value) => setLockedEvaluationMode(value as typeof lockedEvaluationMode)}>
                  <SelectTrigger className="h-12 rounded-[18px] bg-white font-black">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ai">AI</SelectItem>
                    <SelectItem value="human">Human</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </section>

          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Submission window</h3>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Leave either date empty if submissions should not be constrained by that side of the window.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-sm font-black text-[#454745]" htmlFor="submissionOpensAt">Opens</label>
                <Input
                  id="submissionOpensAt"
                  type="datetime-local"
                  value={submissionOpensAt}
                  onChange={(event) => setSubmissionOpensAt(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] bg-white font-semibold"
                />
              </div>
              <div>
                <label className="text-sm font-black text-[#454745]" htmlFor="submissionClosesAt">Closes</label>
                <Input
                  id="submissionClosesAt"
                  type="datetime-local"
                  value={submissionClosesAt}
                  onChange={(event) => setSubmissionClosesAt(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] bg-white font-semibold"
                />
              </div>
            </div>
          </section>

          <Button onClick={saveWorkflow} disabled={saving} className="rounded-full font-black">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save workflow
          </Button>
        </div>
      ) : selectedTab === 'rubric' ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
            <RubricGroupSelector
              groups={rubricGroups}
              activeGroupId={activeRubricGroupId}
              currentMetrics={metrics}
              onGroupsChange={setRubricGroups}
              onActiveGroupChange={(groupId, newMetrics) => {
                setActiveRubricGroupId(groupId)
                setMetrics(newMetrics)
              }}
              cohortId={cohort.cohort_id}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={resetRubric} disabled={saving} className="rounded-full font-black">
                <RotateCcw className="size-4" />
                Use system rubric
              </Button>
              <Select
                value={copySourceCohortId}
                onValueChange={setCopySourceCohortId}
                disabled={copyingRubric || rubricCopySources.length === 0}
              >
                <SelectTrigger className="h-10 w-full rounded-full bg-white font-black sm:w-[260px]">
                  <SelectValue placeholder="Existing team" />
                </SelectTrigger>
                <SelectContent>
                  {rubricCopySources.map((item) => (
                    <SelectItem key={item.cohort_id} value={item.cohort_id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                onClick={copyRubricFromTeam}
                disabled={copyingRubric || !copySourceCohortId}
                className="rounded-full font-black"
              >
                {copyingRubric ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
                Copy rubric from team
              </Button>
            </div>
          </div>

          <WeightValidator metrics={metrics} />
          <RubricJsonImporter metrics={metrics} onImport={setMetrics} />
          <div className="space-y-3">
            {metrics.map((metric, index) => (
              <MetricCard
                key={metric.id}
                metric={metric}
                onUpdate={(updated) => updateMetric(index, updated)}
                onDelete={() => deleteMetric(index)}
                onMoveUp={() => moveMetric(index, 'up')}
                onMoveDown={() => moveMetric(index, 'down')}
                canMoveUp={index > 0}
                canMoveDown={index < metrics.length - 1}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-3 border-t border-[rgba(14,15,12,0.08)] pt-2">
            <Button
              variant="outline"
              onClick={addMetric}
              disabled={metrics.length >= 15}
              className="rounded-full border-dashed border-2 border-[rgba(14,15,12,0.14)] font-black text-[#454745] hover:border-[#163300] hover:text-[#0e0f0c]"
            >
              <Plus className="size-4" />
              Add metric{metrics.length >= 15 ? ' (max)' : ''}
            </Button>
            <Button onClick={saveRubric} disabled={saving} className="rounded-full font-black">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save team rubric
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Evaluation prompt</h3>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Team-specific evaluator instructions. Required variables must remain present.
            </p>
            <Textarea
              value={promptTemplate}
              onChange={(event) => setPromptTemplate(event.target.value)}
              rows={12}
              className="mt-4 min-h-[260px] rounded-[18px] bg-white font-mono text-sm"
            />
            <p className="mt-2 text-xs font-semibold text-[#454745]">
              Required: <code className="rounded bg-white px-1.5 py-0.5 font-mono">{'{{criteria_list}}'}</code>
            </p>
          </section>

          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Visual analysis prompt</h3>
            <Textarea
              value={visualPromptTemplate}
              onChange={(event) => setVisualPromptTemplate(event.target.value)}
              rows={8}
              className="mt-4 min-h-[180px] rounded-[18px] bg-white font-mono text-sm"
            />
            <p className="mt-2 text-xs font-semibold text-[#454745]">
              Required when set: <code className="rounded bg-white px-1.5 py-0.5 font-mono">{'{{deck_content}}'}</code>
            </p>
          </section>

          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Evaluation guidance</h3>
            <Textarea
              value={guidancePrompt}
              onChange={(event) => setGuidancePrompt(event.target.value)}
              rows={8}
              className="mt-4 min-h-[180px] rounded-[18px] bg-white font-mono text-sm"
              placeholder="Example: Be strict about evidence quality. Penalize vague claims not backed by traction data or customer proof."
            />
          </section>

          <Button onClick={savePrompt} disabled={saving} className="rounded-full font-black">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save team prompt
          </Button>
        </div>
      )}
    </div>
  )
}
