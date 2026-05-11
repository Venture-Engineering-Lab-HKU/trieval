'use client'

import { useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { MetricCard } from '@/components/metric-card'
import { WeightValidator } from '@/components/weight-validator'
import { PromptEditor } from '@/components/prompt-editor'
import { RubricGroupSelector } from '@/components/rubric-group-selector'
import { Textarea } from '@/components/ui/textarea'
import { EvaluationMetric, RubricGroup } from '@/lib/types'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { toast } from 'sonner'
import { FileText, Loader2, Plus, RotateCcw, Save, Shield, SlidersHorizontal } from 'lucide-react'

type Tab = 'rubric' | 'prompts' | 'guidance'

export default function EvaluationSettingsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [tab, setTab] = useState<Tab>('rubric')
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [promptTemplate, setPromptTemplate] = useState('')
  const [visualPromptTemplate, setVisualPromptTemplate] = useState('')
  const [guidancePrompt, setGuidancePrompt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)

  useEffect(() => {
    if (authorized) loadSettings()
  }, [authorized])

  const loadSettings = async () => {
    setLoading(true)
    try {
      const [settingsRes, groupsRes] = await Promise.all([
        authFetch('/api/settings/evaluation'),
        authFetch('/api/rubric-groups'),
      ])

      if (!settingsRes.ok) throw new Error('Failed to load settings')

      const data = await settingsRes.json()
      setMetrics(data.metrics || [])
      setPromptTemplate(data.promptTemplate || '')
      setVisualPromptTemplate(data.visualPromptTemplate || '')
      setGuidancePrompt(data.guidancePrompt || '')
      setActiveRubricGroupId(data.activeRubricGroupId || null)

      if (groupsRes.ok) {
        const groupsData = await groupsRes.json()
        setRubricGroups(groupsData.groups || [])
      }
    } catch (error) {
      console.error('Error loading settings:', error)
      toast.error('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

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
    if (!visualPromptTemplate.includes('{{deck_content}}')) {
      toast.error('Visual prompt must include {{deck_content}}')
      return
    }
    await callSave({ promptTemplate, visualPromptTemplate }, 'Default prompts saved')
  }

  const saveGuidance = async () => {
    await callSave({ guidancePrompt }, 'Guidance saved')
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
      setVisualPromptTemplate(data.visualPromptTemplate || '')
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
      min_score: 0,
      max_score: 10,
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

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">

        {/* Header */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-5xl font-black leading-none tracking-normal">System defaults</h1>
              <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                Manage the default rubric, evaluation prompts, and global guidance that users inherit when they start a new evaluation or create custom copies.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={resetToDefaults}
              disabled={saving}
              className="h-11 shrink-0 border-[rgba(14,15,12,0.14)] font-semibold text-[#454745] hover:bg-[#fbfcf8] hover:text-[#0e0f0c]"
            >
              <RotateCcw className="size-4" />
              Reset to defaults
            </Button>
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">

          {/* Sidebar nav */}
          <aside className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
            <NavButton
              active={tab === 'rubric'}
              icon={<SlidersHorizontal className="size-4" />}
              label="Default Rubric"
              description="Scoring criteria and weights"
              onClick={() => setTab('rubric')}
            />
            <NavButton
              active={tab === 'prompts'}
              icon={<FileText className="size-4" />}
              label="Default Prompts"
              description="Evaluation and visual prompts"
              onClick={() => setTab('prompts')}
            />
            <NavButton
              active={tab === 'guidance'}
              icon={<Shield className="size-4" />}
              label="Guidance"
              description="Global evaluation standards"
              onClick={() => setTab('guidance')}
            />
          </aside>

          {/* Main content */}
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">

            {/* Default Rubric */}
            {tab === 'rubric' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Default Rubric"
                  subtitle="The system rubric all users see by default. Users can copy it to create their own custom version."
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

            {/* Default Prompts */}
            {tab === 'prompts' && (
              <div className="space-y-6">
                <SectionHeader
                  title="Default Prompts"
                  subtitle="System prompt templates users copy when creating their own. Required variables must remain present."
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
                      Sent to GPT Vision for slide design reviews. Must include{' '}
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
                  subtitle="Global enforcement standards applied across all judge evaluations. Sets tone, rigor, and evidence expectations."
                />
                <Textarea
                  value={guidancePrompt}
                  onChange={(e) => setGuidancePrompt(e.target.value)}
                  rows={14}
                  className="min-h-[320px] rounded-[22px] font-mono text-sm"
                  placeholder="Example: Be strict about evidence quality. Penalize claims not supported by traction, customer proof, or a credible go-to-market plan."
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
