'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { MetricCard } from '@/components/metric-card'
import { WeightValidator } from '@/components/weight-validator'
import { RubricGroupSelector } from '@/components/rubric-group-selector'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { toast } from 'sonner'
import {
  SettingsHero,
  SettingsPageShell,
  SettingsSectionHeader,
  SettingsSidebar,
  SettingsSidebarButton,
  SettingsStatusBadge,
  SettingsSurface,
  SettingsWorkspace,
} from '@/components/settings-shell'
import {
  Loader2,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  CalendarClock,
} from 'lucide-react'

type Tab = 'workflow' | 'rubric'

type Cohort = {
  cohort_id: string
  name: string
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

// ─────────────────────────────────────────────────────────────
// Note: this page is nested inside /team-admin/layout.tsx which
// already enforces useRequireRole(['admin']). No duplicate guard needed.
// ─────────────────────────────────────────────────────────────

export default function TeamAdminSettingsPage() {
  const [tab, setTab] = useState<Tab>('workflow')
  const [cohortId, setCohortId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [source, setSource] = useState<'cohort' | 'system'>('system')

  // Rubric tab
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)

  // Prompt tab
  const [promptTemplate, setPromptTemplate] = useState('')
  const [visualPromptTemplate, setVisualPromptTemplate] = useState('')

  // Guidance tab
  const [guidancePrompt, setGuidancePrompt] = useState('')

  // LLM tab
  const [llmProvider, setLlmProvider] = useState<LLMProvider | ''>('')

  // Workflow tab
  const [evaluationModePolicy, setEvaluationModePolicy] = useState<'entrepreneur_choice' | 'locked'>('entrepreneur_choice')
  const [lockedEvaluationMode, setLockedEvaluationMode] = useState<'ai' | 'human' | 'hybrid'>('ai')
  const [submissionOpensAt, setSubmissionOpensAt] = useState('')
  const [submissionClosesAt, setSubmissionClosesAt] = useState('')

  // Discover cohortId + load settings on mount
  const discoverAndLoad = useCallback(async () => {
    setLoading(true)
    try {
      // 1. Find cohort belonging to this admin
      const cohortsRes = await authFetch('/api/cohorts')
      if (!cohortsRes.ok) throw new Error('Failed to load team')
      const { cohorts } = await cohortsRes.json()
      if (!cohorts || cohorts.length === 0) {
        toast.error('No team assigned to your account yet')
        setLoading(false)
        return
      }
      const cid = cohorts[0].cohort_id as string
      setCohortId(cid)
      setEvaluationModePolicy(cohorts[0].evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice')
      setLockedEvaluationMode(
        ['ai', 'human', 'hybrid'].includes(cohorts[0].locked_evaluation_mode)
          ? cohorts[0].locked_evaluation_mode
          : 'ai'
      )
      setSubmissionOpensAt(cohorts[0].submission_opens_at ? cohorts[0].submission_opens_at.slice(0, 16) : '')
      setSubmissionClosesAt(cohorts[0].submission_closes_at ? cohorts[0].submission_closes_at.slice(0, 16) : '')

      // 2. Load settings for that cohort
      await loadSettings(cid)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void discoverAndLoad()
  }, [discoverAndLoad])

  const loadSettings = async (cid: string) => {
    const [settingsRes, groupsRes] = await Promise.all([
      authFetch(`/api/cohorts/${cid}/settings`),
      authFetch(`/api/cohorts/${cid}/rubric-groups`),
    ])

    if (!settingsRes.ok) throw new Error('Failed to load cohort settings')
    const { settings } = await settingsRes.json()

    setSource(settings._source ?? 'system')
    setMetrics(settings.evaluation_metrics ?? [])
    setPromptTemplate(settings.evaluation_prompt_template ?? '')
    setVisualPromptTemplate(settings.visual_analysis_prompt_template ?? '')
    setGuidancePrompt(settings.guidance_prompt ?? '')
    setLlmProvider(settings.default_llm_provider ?? '')
    setActiveRubricGroupId(settings.active_rubric_group_id ?? null)

    if (groupsRes.ok) {
      const { groups } = await groupsRes.json()
      setRubricGroups(groups ?? [])
    }
  }

  const save = async (payload: Record<string, unknown>, successMsg: string) => {
    if (!cohortId) return
    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Save failed')
      }
      setSource('cohort')
      toast.success(successMsg)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save')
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
    await save({ evaluation_metrics: metrics }, 'Rubric saved for your team')
  }

  const savePrompts = async () => {
    if (!promptTemplate.includes('{{criteria_list}}')) {
      toast.error('Evaluation prompt must include {{criteria_list}}')
      return
    }
    if (!visualPromptTemplate.includes('{{deck_content}}')) {
      toast.error('Visual prompt must include {{deck_content}}')
      return
    }
    await save(
      { evaluation_prompt_template: promptTemplate, visual_analysis_prompt_template: visualPromptTemplate },
      'Prompts saved for your team'
    )
  }

  const saveGuidance = async () => {
    await save({ guidance_prompt: guidancePrompt }, 'Guidance saved for your team')
  }

  const saveLlm = async () => {
    if (!llmProvider) {
      toast.error('Select an LLM provider first')
      return
    }
    await save({ default_llm_provider: llmProvider }, 'LLM provider saved for your team')
  }

  const saveWorkflow = async () => {
    if (!cohortId) return
    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_mode_policy: evaluationModePolicy,
          locked_evaluation_mode: evaluationModePolicy === 'locked' ? lockedEvaluationMode : null,
          submission_opens_at: submissionOpensAt ? new Date(submissionOpensAt).toISOString() : null,
          submission_closes_at: submissionClosesAt ? new Date(submissionClosesAt).toISOString() : null,
        }),
      })
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to save workflow settings')
      }
      toast.success('Workflow settings saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save workflow settings')
    } finally {
      setSaving(false)
    }
  }

  const resetToSystem = async () => {
    if (!cohortId) return
    if (!confirm('Reset all settings to the system defaults? Your team overrides will be removed.')) return
    setSaving(true)
    try {
      // Clear by upserting nulls for all fields — the API resolves them to system defaults
      const res = await authFetch(`/api/cohorts/${cohortId}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: null,
          evaluation_prompt_template: null,
          visual_analysis_prompt_template: null,
          default_llm_provider: null,
          guidance_prompt: null,
          active_rubric_group_id: null,
        }),
      })
      if (!res.ok) throw new Error('Reset failed')
      await loadSettings(cohortId)
      setSource('system')
      toast.success('Reset to system defaults')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset')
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
      min_score: 0,
      max_score: 10,
    }
    setMetrics([...metrics, newMetric])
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
    if (confirm('Delete this metric?')) {
      const next = metrics.filter((_, i) => i !== index)
      next.forEach((m, i) => { m.order = i + 1 })
      setMetrics(next)
    }
  }

  const moveMetric = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === metrics.length - 1)) return
    const next = [...metrics]
    const target = direction === 'up' ? index - 1 : index + 1
    ;[next[index], next[target]] = [next[target], next[index]]
    next.forEach((m, i) => { m.order = i + 1 })
    setMetrics(next)
  }

  if (loading) return <PageLoader label="Loading team settings" />

  if (!cohortId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbfcf8]">
        <div className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-10 text-center max-w-sm">
          <p className="font-black text-xl">No team assigned</p>
          <p className="mt-2 text-sm text-[#454745] font-semibold">
            Ask a super admin to assign you to a cohort first.
          </p>
        </div>
      </div>
    )
  }

  return (
    <SettingsPageShell>
      <SettingsHero
        eyebrow="Program Lead"
        title="Team settings"
        description="Customise evaluation settings for your cohort. Overrides apply only to your team while system defaults remain unchanged."
        actions={
          <Button
            variant="outline"
            onClick={resetToSystem}
            disabled={saving}
            className="h-11 shrink-0 border-[rgba(14,15,12,0.14)] font-semibold text-[#454745] hover:bg-[#fbfcf8] hover:text-[#0e0f0c]"
          >
            <RotateCcw className="size-4" />
            Reset to system defaults
          </Button>
        }
      >
        <div className="flex items-center gap-2">
          <SettingsStatusBadge
            active={source === 'cohort'}
            activeLabel="Team override active"
            inactiveLabel="Using system defaults"
          />
        </div>
      </SettingsHero>

      <SettingsWorkspace
        sidebar={
          <SettingsSidebar>
            <NavButton
              active={tab === 'workflow'}
              icon={<CalendarClock className="size-4" />}
              label="Workflow"
              description="Mode locks and submission window"
              onClick={() => setTab('workflow')}
            />
            <NavButton
              active={tab === 'rubric'}
              icon={<SlidersHorizontal className="size-4" />}
              label="Rubric"
              description="Scoring criteria and weights"
              onClick={() => setTab('rubric')}
            />
            <NavButton
              active={tab === 'prompt'}
              icon={<FileText className="size-4" />}
              label="Prompt"
              description="Evaluation prompt template"
              onClick={() => setTab('prompt')}
            />
            <NavButton
              active={tab === 'guidance'}
              icon={<Shield className="size-4" />}
              label="Guidance"
              description="Evaluation standards"
              onClick={() => setTab('guidance')}
            />
            <NavButton
              active={tab === 'llm'}
              icon={<Cpu className="size-4" />}
              label="LLM"
              description="Model provider override"
              onClick={() => setTab('llm')}
            />
            <NavButton
              active={tab === 'test'}
              icon={<TestTube2 className="size-4" />}
              label="Test PDF"
              description="Dry-run with your settings"
              onClick={() => setTab('test')}
            />
          </SettingsSidebar>
        }
      >
        <SettingsSurface>

            {tab === 'workflow' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Workflow"
                  subtitle="Control how entrepreneurs submit into this team, including evaluation mode locks and optional submission windows."
                />

                <div className="grid gap-5">
                  <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
                    <h3 className="text-lg font-black">Evaluation mode</h3>
                    <p className="mt-1 text-sm font-semibold text-[#454745]">
                      Lock all submissions to one mode, or let entrepreneurs choose during submission.
                    </p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setEvaluationModePolicy('entrepreneur_choice')}
                        className={`rounded-[20px] border p-4 text-left font-black transition ${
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
                        className={`rounded-[20px] border p-4 text-left font-black transition ${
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

                  <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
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
                </div>

                <Button onClick={saveWorkflow} disabled={saving} className="font-black">
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  Save workflow
                </Button>
              </div>
            )}

            {/* Rubric */}
            {tab === 'rubric' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Rubric"
                  subtitle="Define the scoring criteria and weights your cohort will use. Overrides the system default only for your team."
                />
                <RubricGroupSelector
                  groups={rubricGroups}
                  activeGroupId={activeRubricGroupId}
                  currentMetrics={metrics}
                  onGroupsChange={setRubricGroups}
                  onActiveGroupChange={(groupId, newMetrics) => {
                    setActiveRubricGroupId(groupId)
                    setMetrics(newMetrics)
                  }}
                  cohortId={cohortId}
                />
                <WeightValidator metrics={metrics} />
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
                <div className="flex flex-wrap gap-3 pt-2 border-t border-[rgba(14,15,12,0.08)]">
                  <Button
                    variant="outline"
                    onClick={addMetric}
                    disabled={metrics.length >= 15}
                    className="border-dashed border-2 border-[rgba(14,15,12,0.14)] font-semibold text-[#454745] hover:border-[#163300] hover:text-[#0e0f0c]"
                  >
                    <Plus className="size-4" />
                    Add metric{metrics.length >= 15 ? ' (max)' : ''}
                  </Button>
                  <Button
                    onClick={saveRubric}
                    disabled={saving}
                    className="text-white font-semibold"
                    style={{ backgroundColor: '#163300' }}
                  >
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Save rubric
                  </Button>
                </div>
              </div>
            )}

            {/* Prompt */}
            {tab === 'prompt' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Prompt"
                  subtitle="Customise the evaluation and visual analysis prompts for your cohort's judges. Must include required placeholders."
                />
                <div>
                  <h3 className="mb-3 text-base font-black">Evaluation Prompt</h3>
                  <PromptEditor
                    value={promptTemplate}
                    onChange={setPromptTemplate}
                  />
                </div>
                <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] p-5 space-y-3">
                  <div>
                    <h3 className="font-black text-base">Visual Analysis Prompt</h3>
                    <p className="mt-1 text-sm font-semibold text-[#454745]">
                      Must include{' '}
                      <code className="rounded bg-[#fbfcf8] px-1.5 py-0.5 font-mono text-xs">{'{{deck_content}}'}</code>
                      {' '}and optionally{' '}
                      <code className="rounded bg-[#fbfcf8] px-1.5 py-0.5 font-mono text-xs">{'{{deck_url}}'}</code>.
                    </p>
                  </div>
                  <Textarea
                    value={visualPromptTemplate}
                    onChange={(e) => setVisualPromptTemplate(e.target.value)}
                    rows={10}
                    className="min-h-[200px] rounded-[18px] font-mono text-sm"
                  />
                  <p className="text-xs font-semibold text-[#454745] text-right">{visualPromptTemplate.length} characters</p>
                </div>
                <div className="pt-2 border-t border-[rgba(14,15,12,0.08)]">
                  <Button
                    onClick={savePrompts}
                    disabled={saving}
                    className="text-white font-semibold"
                    style={{ backgroundColor: '#163300' }}
                  >
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Save prompts
                  </Button>
                </div>
              </div>
            )}

            {/* Guidance */}
            {tab === 'guidance' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Guidance"
                  subtitle="Standards and evidence requirements injected into every evaluation for this cohort."
                />
                <Textarea
                  value={guidancePrompt}
                  onChange={(e) => setGuidancePrompt(e.target.value)}
                  rows={14}
                  className="min-h-[320px] rounded-[22px] font-mono text-sm"
                  placeholder="Example: Be strict about evidence quality. Penalize vague claims not backed by traction data or customer proof."
                />
                <div className="flex items-center justify-between pt-2 border-t border-[rgba(14,15,12,0.08)]">
                  <p className="text-xs font-semibold text-[#454745]">{guidancePrompt.length} characters</p>
                  <Button
                    onClick={saveGuidance}
                    disabled={saving}
                    className="text-white font-semibold"
                    style={{ backgroundColor: '#163300' }}
                  >
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Save guidance
                  </Button>
                </div>
              </div>
            )}

            {/* LLM */}
            {tab === 'llm' && (
              <div className="space-y-6">
                <SectionHeader
                  title="LLM Provider"
                  subtitle="Override the AI model used for evaluations in your cohort. Defaults to the system-level selection if left unchanged."
                />
                <div className="space-y-3">
                  <Select
                    value={llmProvider}
                    onValueChange={(v) => setLlmProvider(v as LLMProvider)}
                  >
                    <SelectTrigger className="w-full max-w-sm border-gray-200 focus:ring-[#163300]">
                      <SelectValue placeholder="Select LLM provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {LLM_PROVIDER_ORDER.map((p) => (
                        <SelectItem key={p} value={p}>
                          <div>
                            <span className="font-black">{LLM_CONFIGS[p].model}</span>
                            {LLM_CONFIGS[p].description && (
                              <span className="ml-2 text-xs text-[#454745]">{LLM_CONFIGS[p].description}</span>
                            )}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs font-semibold text-[#454745]">
                    Current: <strong>{llmProvider ? LLM_CONFIGS[llmProvider as LLMProvider]?.model : 'System default'}</strong>
                  </p>
                </div>
                <div className="pt-2 border-t border-[rgba(14,15,12,0.08)]">
                  <Button
                    onClick={saveLlm}
                    disabled={saving || !llmProvider}
                    className="text-white font-semibold"
                    style={{ backgroundColor: '#163300' }}
                  >
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Save LLM preference
                  </Button>
                </div>
              </div>
            )}

            {/* Test PDF */}
            {tab === 'test' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Test PDF"
                  subtitle="Upload a pitch deck PDF to run a dry-run evaluation with your current cohort settings. Results are ephemeral and never saved."
                />
                <div className="rounded-[18px] border border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] px-4 py-3 text-xs font-semibold text-[#454745]">
                  <BookOpen className="inline-block size-3.5 mr-1.5 -mt-0.5" />
                  This uses your cohort&apos;s current effective settings (metrics, prompt, guidance). The result won&apos;t create an evaluation job or affect any scores.
                </div>
                <RubricTestRunner cohortId={cohortId} />
              </div>
            )}

        </SettingsSurface>
      </SettingsWorkspace>
    </SettingsPageShell>
  )
}

function NavButton({
  active,
  icon,
  label,
  description,
  onClick,
}: {
  active: boolean
  icon: ReactNode
  label: string
  description: string
  onClick: () => void
}) {
  return <SettingsSidebarButton active={active} icon={icon} label={label} description={description} onClick={onClick} />
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return <SettingsSectionHeader title={title} subtitle={subtitle} />
}
