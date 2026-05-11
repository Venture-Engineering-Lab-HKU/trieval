'use client'

import { useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { MetricCard } from '@/components/metric-card'
import { WeightValidator } from '@/components/weight-validator'
import { PromptEditor } from '@/components/prompt-editor'
import { RubricGroupSelector } from '@/components/rubric-group-selector'
import { RubricTestRunner } from '@/components/rubric-test-runner'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type { LLMProvider } from '@/lib/types'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { toast } from 'sonner'
import {
  BookOpen,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Cpu,
  TestTube2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { LLM_PROVIDER_ORDER, LLM_CONFIGS } from '@/lib/llm-providers'

type Tab = 'rubric' | 'prompt' | 'guidance' | 'llm' | 'test'

// ─────────────────────────────────────────────────────────────
// Note: this page is nested inside /team-admin/layout.tsx which
// already enforces useRequireRole(['admin']). No duplicate guard needed.
// ─────────────────────────────────────────────────────────────

export default function TeamAdminSettingsPage() {
  const [tab, setTab] = useState<Tab>('rubric')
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

  // Discover cohortId + load settings on mount
  useEffect(() => {
    void discoverAndLoad()
  }, [])

  const discoverAndLoad = async () => {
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

      // 2. Load settings for that cohort
      await loadSettings(cid)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team settings')
    } finally {
      setLoading(false)
    }
  }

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
      <div className="min-h-screen bg-[#fbfcf8] flex items-center justify-center">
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
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">

        {/* Header */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-5xl font-black leading-none tracking-normal">Team settings</h1>
                <Badge
                  className={`ml-2 rounded-full text-xs font-black ${
                    source === 'cohort'
                      ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
                      : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#fbfcf8] border border-[rgba(14,15,12,0.10)]'
                  }`}
                >
                  {source === 'cohort' ? 'Team override active' : 'Using system defaults'}
                </Badge>
              </div>
              <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                Customise evaluation settings for your cohort. Overrides apply only to your team — system defaults remain unchanged.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={resetToSystem}
              disabled={saving}
              className="h-11 shrink-0 border-[rgba(14,15,12,0.14)] font-semibold text-[#454745] hover:bg-[#fbfcf8] hover:text-[#0e0f0c]"
            >
              <RotateCcw className="size-4" />
              Reset to system defaults
            </Button>
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">

          {/* Sidebar nav */}
          <aside className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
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
          </aside>

          {/* Main content */}
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">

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

          </section>
        </div>
      </main>
    </div>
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
  return (
    <button
      type="button"
      onClick={onClick}
      className={`mb-2 flex w-full items-start gap-3 rounded-[18px] px-4 py-3 text-left transition ${
        active ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>
        <span className="block text-sm font-black">{label}</span>
        <span className={`block text-xs font-semibold ${active ? 'text-white/60' : 'text-[#454745]'}`}>{description}</span>
      </span>
    </button>
  )
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="border-b border-[rgba(14,15,12,0.10)] pb-5">
      <h2 className="text-3xl font-black">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">{subtitle}</p>
    </div>
  )
}
