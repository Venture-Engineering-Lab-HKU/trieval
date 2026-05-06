'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import {
  CheckCircle2,
  Copy,
  FileText,
  Plus,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UsersRound,
} from 'lucide-react'
import { toast } from 'sonner'

type RubricVersion = {
  rubric_version_id: string
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejection_reasons: string[]
  status: string
  source_type: string
  is_default: boolean
}

type PromptVersion = {
  prompt_version_id: string
  name: string
  description?: string | null
  prompt_template: string
  visual_prompt_template?: string | null
  guidance_prompt?: string | null
  status: string
  source_type: string
  is_default: boolean
}

type CustomJudge = {
  custom_judge_id: string
  source_judge_id?: string | null
  name: string
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  prompt_override?: string | null
  is_default_pool: boolean
}

type SystemJudge = {
  judge_id: string
  name: string
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
}

type Preferences = {
  default_rubric_version_id?: string | null
  default_prompt_version_id?: string | null
  advanced_research_default: boolean
  reviewer_selection_default: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  avoid_previous_judges_default: boolean
}

type ConfigPayload = {
  preferences: Preferences
  rubrics: RubricVersion[]
  prompts: PromptVersion[]
  customJudges: CustomJudge[]
  systemJudges: SystemJudge[]
}

type Tab = 'defaults' | 'rubrics' | 'prompts' | 'reviewers'

const SYSTEM_RUBRIC_ID = 'system-default-rubric'
const SYSTEM_PROMPT_ID = 'system-default-prompt'

function cloneMetric(metric: EvaluationMetric): EvaluationMetric {
  return { ...metric }
}

export default function EntrepreneurSettingsPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<Tab>('defaults')
  const [config, setConfig] = useState<ConfigPayload | null>(null)
  const [rubricId, setRubricId] = useState(SYSTEM_RUBRIC_ID)
  const [promptId, setPromptId] = useState(SYSTEM_PROMPT_ID)
  const [rubricDraft, setRubricDraft] = useState<RubricVersion | null>(null)
  const [promptDraft, setPromptDraft] = useState<PromptVersion | null>(null)
  const [judgeDraft, setJudgeDraft] = useState<Partial<CustomJudge>>({})

  const load = async () => {
    setLoading(true)
    try {
      const response = await authFetch('/api/entrepreneur/evaluation-settings')
      if (!response.ok) throw new Error('Failed to load evaluation setup')
      const payload = await response.json()
      setConfig(payload)
      setRubricId(payload.preferences?.default_rubric_version_id || SYSTEM_RUBRIC_ID)
      setPromptId(payload.preferences?.default_prompt_version_id || SYSTEM_PROMPT_ID)
      setRubricDraft(payload.rubrics?.find((r: RubricVersion) => r.rubric_version_id === (payload.preferences?.default_rubric_version_id || SYSTEM_RUBRIC_ID)) || payload.rubrics?.[0] || null)
      setPromptDraft(payload.prompts?.find((p: PromptVersion) => p.prompt_version_id === (payload.preferences?.default_prompt_version_id || SYSTEM_PROMPT_ID)) || payload.prompts?.[0] || null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load evaluation setup')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (authorized) load()
  }, [authorized])

  const selectedRubric = useMemo(
    () => config?.rubrics.find((rubric) => rubric.rubric_version_id === rubricId) || null,
    [config, rubricId]
  )

  const selectedPrompt = useMemo(
    () => config?.prompts.find((prompt) => prompt.prompt_version_id === promptId) || null,
    [config, promptId]
  )

  const savePreferences = async (updates?: Partial<Preferences>) => {
    if (!config) return
    setSaving(true)
    try {
      const body = {
        resource: 'preferences',
        default_rubric_version_id: rubricId,
        default_prompt_version_id: promptId,
        advanced_research_default: config.preferences.advanced_research_default,
        reviewer_selection_default: config.preferences.reviewer_selection_default,
        default_system_judge_ids: config.preferences.default_system_judge_ids,
        default_custom_judge_ids: config.preferences.default_custom_judge_ids,
        avoid_previous_judges_default: config.preferences.avoid_previous_judges_default,
        ...updates,
      }
      const response = await authFetch('/api/entrepreneur/evaluation-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save defaults')
      toast.success('Evaluation defaults saved')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save defaults')
    } finally {
      setSaving(false)
    }
  }

  const saveRubric = async () => {
    if (!rubricDraft) return
    setSaving(true)
    try {
      const response = await authFetch('/api/entrepreneur/evaluation-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'rubric',
          id: rubricDraft.rubric_version_id,
          name: rubricDraft.name,
          description: rubricDraft.description,
          metrics: rubricDraft.metrics,
          rejection_reasons: rubricDraft.rejection_reasons,
          is_default: rubricDraft.is_default,
        }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save rubric')
      toast.success('Rubric saved')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save rubric')
    } finally {
      setSaving(false)
    }
  }

  const savePrompt = async () => {
    if (!promptDraft) return
    setSaving(true)
    try {
      const response = await authFetch('/api/entrepreneur/evaluation-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'prompt',
          id: promptDraft.prompt_version_id,
          name: promptDraft.name,
          description: promptDraft.description,
          prompt_template: promptDraft.prompt_template,
          visual_prompt_template: promptDraft.visual_prompt_template,
          guidance_prompt: promptDraft.guidance_prompt,
          is_default: promptDraft.is_default,
        }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save prompt')
      toast.success('Prompt saved')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save prompt')
    } finally {
      setSaving(false)
    }
  }

  const createFromDefault = async (resource: 'rubric' | 'prompt') => {
    setSaving(true)
    try {
      const response = await authFetch('/api/entrepreneur/evaluation-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource, action: 'duplicate-default' }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not create copy')
      toast.success(resource === 'rubric' ? 'Rubric copy created' : 'Prompt copy created')
      await load()
      setTab(resource === 'rubric' ? 'rubrics' : 'prompts')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create copy')
    } finally {
      setSaving(false)
    }
  }

  const saveJudge = async () => {
    setSaving(true)
    try {
      const response = await authFetch('/api/entrepreneur/evaluation-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'judge',
          id: judgeDraft.custom_judge_id,
          judge: {
            ...judgeDraft,
            traits: {
              strictness: 3,
              risk_tolerance: 3,
              experience_level: 3,
              industry_focus: judgeDraft.expertise ? judgeDraft.expertise.split(',').map((item) => item.trim()).filter(Boolean) : ['General'],
            },
            is_default_pool: judgeDraft.is_default_pool !== false,
          },
        }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save reviewer')
      toast.success('Reviewer saved')
      setJudgeDraft({})
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save reviewer')
    } finally {
      setSaving(false)
    }
  }

  if (checking || loading) return <PageLoader label="Loading evaluation setup" />
  if (!authorized || !config) return null

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-5xl font-black leading-none tracking-normal">Evaluation setup</h1>
              <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                Control how your pitch decks are scored. Defaults apply to future evaluations, while completed reports keep their original snapshots.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryCard label="Rubrics" value={String(config.rubrics.length)} />
              <SummaryCard label="Prompts" value={String(config.prompts.length)} />
              <SummaryCard label="Custom reviewers" value={String(config.customJudges.length)} />
              <SummaryCard label="Research" value={config.preferences.advanced_research_default ? 'On' : 'Off'} />
            </div>
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
            <NavButton active={tab === 'defaults'} icon={<Settings2 className="size-4" />} label="Defaults" onClick={() => setTab('defaults')} />
            <NavButton active={tab === 'rubrics'} icon={<SlidersHorizontal className="size-4" />} label="Rubrics" onClick={() => setTab('rubrics')} />
            <NavButton active={tab === 'prompts'} icon={<FileText className="size-4" />} label="Prompts" onClick={() => setTab('prompts')} />
            <NavButton active={tab === 'reviewers'} icon={<UsersRound className="size-4" />} label="Reviewers" onClick={() => setTab('reviewers')} />
          </aside>

          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
            {tab === 'defaults' && (
              <div className="space-y-5">
                <SectionHeader title="Defaults" subtitle="These choices are used when you start a new evaluation." />
                <div className="grid gap-4 xl:grid-cols-2">
                  <ChoiceBlock title="Default rubric" value={selectedRubric?.name || 'System default'}>
                    <SelectLike value={rubricId} onChange={setRubricId} options={config.rubrics.map((rubric) => ({ id: rubric.rubric_version_id, label: rubric.name }))} />
                  </ChoiceBlock>
                  <ChoiceBlock title="Default prompt" value={selectedPrompt?.name || 'System default'}>
                    <SelectLike value={promptId} onChange={setPromptId} options={config.prompts.map((prompt) => ({ id: prompt.prompt_version_id, label: prompt.name }))} />
                  </ChoiceBlock>
                </div>
                <div className="grid gap-4 xl:grid-cols-3">
                  <ToggleCard
                    title="Internet research"
                    description="Checks market, competitors, and outside context before scoring."
                    checked={config.preferences.advanced_research_default}
                    onChange={(checked) => setConfig({ ...config, preferences: { ...config.preferences, advanced_research_default: checked } })}
                  />
                  <ToggleCard
                    title="Different reviewers"
                    description="Prefer judges who have not reviewed earlier versions."
                    checked={config.preferences.avoid_previous_judges_default}
                    onChange={(checked) => setConfig({ ...config, preferences: { ...config.preferences, avoid_previous_judges_default: checked } })}
                  />
                  <ChoiceBlock title="Reviewer selection" value={config.preferences.reviewer_selection_default === 'manual' ? 'Manual' : 'Automatic'}>
                    <div className="grid grid-cols-2 gap-2">
                      {(['random', 'manual'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setConfig({ ...config, preferences: { ...config.preferences, reviewer_selection_default: mode } })}
                          className={`rounded-full px-4 py-2 text-sm font-black ${config.preferences.reviewer_selection_default === mode ? 'bg-[#0e0f0c] text-white' : 'bg-white text-[#454745]'}`}
                        >
                          {mode === 'random' ? 'Auto' : 'Manual'}
                        </button>
                      ))}
                    </div>
                  </ChoiceBlock>
                </div>
                <Button onClick={() => savePreferences()} disabled={saving}>
                  <Save className="size-4" />
                  Save defaults
                </Button>
              </div>
            )}

            {tab === 'rubrics' && rubricDraft && (
              <div className="space-y-5">
                <SectionHeader
                  title="Rubrics"
                  subtitle="Create your own scoring criteria and weights. Used reports keep the old rubric snapshot."
                  action={<Button variant="outline" onClick={() => createFromDefault('rubric')} disabled={saving}><Copy className="size-4" /> Copy default</Button>}
                />
                <LibrarySelect
                  items={config.rubrics}
                  activeId={rubricDraft.rubric_version_id}
                  idKey="rubric_version_id"
                  onSelect={(item) => setRubricDraft({ ...item, metrics: item.metrics.map(cloneMetric) })}
                />
                <EditableHeader
                  name={rubricDraft.name}
                  description={rubricDraft.description || ''}
                  onName={(name) => setRubricDraft({ ...rubricDraft, name })}
                  onDescription={(description) => setRubricDraft({ ...rubricDraft, description })}
                  disabled={rubricDraft.source_type === 'system'}
                />
                <div className="grid gap-3">
                  {rubricDraft.metrics.map((metric, index) => (
                    <MetricEditor
                      key={`${metric.id}-${index}`}
                      metric={metric}
                      disabled={rubricDraft.source_type === 'system'}
                      onChange={(next) => {
                        const metrics = rubricDraft.metrics.map((item, i) => i === index ? next : item)
                        setRubricDraft({ ...rubricDraft, metrics })
                      }}
                      onRemove={() => setRubricDraft({ ...rubricDraft, metrics: rubricDraft.metrics.filter((_, i) => i !== index).map((item, i) => ({ ...item, order: i + 1 })) })}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="outline"
                    disabled={rubricDraft.source_type === 'system'}
                    onClick={() => setRubricDraft({
                      ...rubricDraft,
                      metrics: [
                        ...rubricDraft.metrics,
                        {
                          id: `custom_${Date.now()}`,
                          name: 'New criterion',
                          description: 'What should reviewers look for?',
                          weight: 10,
                          order: rubricDraft.metrics.length + 1,
                          min_score: 0,
                          max_score: 10,
                        },
                      ],
                    })}
                  >
                    <Plus className="size-4" />
                    Add criterion
                  </Button>
                  <Button disabled={saving || rubricDraft.source_type === 'system'} onClick={saveRubric}>
                    <Save className="size-4" />
                    Save rubric
                  </Button>
                </div>
              </div>
            )}

            {tab === 'prompts' && promptDraft && (
              <div className="space-y-5">
                <SectionHeader
                  title="Prompts"
                  subtitle="Control the instructions used by reviewer personas. Required variables are validated before saving."
                  action={<Button variant="outline" onClick={() => createFromDefault('prompt')} disabled={saving}><Copy className="size-4" /> Copy default</Button>}
                />
                <LibrarySelect
                  items={config.prompts}
                  activeId={promptDraft.prompt_version_id}
                  idKey="prompt_version_id"
                  onSelect={(item) => setPromptDraft({ ...item })}
                />
                <EditableHeader
                  name={promptDraft.name}
                  description={promptDraft.description || ''}
                  onName={(name) => setPromptDraft({ ...promptDraft, name })}
                  onDescription={(description) => setPromptDraft({ ...promptDraft, description })}
                  disabled={promptDraft.source_type === 'system'}
                />
                <Textarea
                  value={promptDraft.prompt_template}
                  onChange={(event) => setPromptDraft({ ...promptDraft, prompt_template: event.target.value })}
                  disabled={promptDraft.source_type === 'system'}
                  className="min-h-[340px] rounded-[22px] font-mono text-sm"
                />
                <div className="rounded-[22px] bg-[#fbfcf8] p-4 text-xs font-bold leading-6 text-[#454745]">
                  Required variables: {'{{judge_name}}'}, {'{{criteria_list}}'}, {'{{deck_content}}'}, {'{{example_scores_json}}'}.
                </div>
                <Button disabled={saving || promptDraft.source_type === 'system'} onClick={savePrompt}>
                  <Save className="size-4" />
                  Save prompt
                </Button>
              </div>
            )}

            {tab === 'reviewers' && (
              <div className="space-y-5">
                <SectionHeader title="Reviewers" subtitle="Create your own reviewer personas without changing the system judge library." />
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
                  <div className="space-y-3">
                    <h3 className="text-base font-black">Your reviewers</h3>
                    {config.customJudges.length === 0 ? (
                      <EmptyPanel title="No custom reviewers yet" description="Create one from scratch or use the system panel as inspiration." />
                    ) : config.customJudges.map((judge) => (
                      <button
                        key={judge.custom_judge_id}
                        type="button"
                        onClick={() => setJudgeDraft(judge)}
                        className="flex w-full items-center justify-between gap-4 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 text-left transition hover:border-[#9fe870]"
                      >
                        <div>
                          <div className="font-black">{judge.name}</div>
                          <div className="mt-1 text-xs font-bold text-[#454745]">{[judge.title, judge.firm].filter(Boolean).join(' · ') || 'Custom reviewer'}</div>
                        </div>
                        {judge.is_default_pool ? <Badge className="bg-[#e2f6d5] text-[#163300]">Active</Badge> : <Badge variant="outline">Paused</Badge>}
                      </button>
                    ))}

                    <h3 className="pt-4 text-base font-black">System panel</h3>
                    <div className="grid gap-2 md:grid-cols-2">
                      {config.systemJudges.slice(0, 8).map((judge) => (
                        <button
                          key={judge.judge_id}
                          type="button"
                          onClick={() => setJudgeDraft({
                            name: judge.name,
                            title: judge.title,
                            firm: judge.firm,
                            expertise: judge.expertise,
                            personality: judge.personality,
                            investment_strategy: judge.investment_strategy,
                            years_in_vc: judge.years_in_vc,
                            source_judge_id: judge.judge_id,
                            is_default_pool: true,
                          } as Partial<CustomJudge>)}
                          className="rounded-[18px] bg-white p-3 text-left text-sm font-bold shadow-[rgba(14,15,12,0.08)_0_0_0_1px] transition hover:bg-[#f2fde8]"
                        >
                          {judge.name}
                          <span className="mt-1 block text-xs text-[#454745]">{judge.expertise || 'General'}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[28px] bg-[#0e0f0c] p-5 text-white">
                    <div className="text-sm font-black text-white/60">Reviewer builder</div>
                    <div className="mt-4 space-y-3">
                      <Input value={judgeDraft.name || ''} onChange={(e) => setJudgeDraft({ ...judgeDraft, name: e.target.value })} placeholder="Reviewer name" className="bg-white text-[#0e0f0c]" />
                      <Input value={judgeDraft.title || ''} onChange={(e) => setJudgeDraft({ ...judgeDraft, title: e.target.value })} placeholder="Title" className="bg-white text-[#0e0f0c]" />
                      <Input value={judgeDraft.firm || ''} onChange={(e) => setJudgeDraft({ ...judgeDraft, firm: e.target.value })} placeholder="Firm" className="bg-white text-[#0e0f0c]" />
                      <Textarea value={judgeDraft.expertise || ''} onChange={(e) => setJudgeDraft({ ...judgeDraft, expertise: e.target.value })} placeholder="Expertise, industries, market focus" className="min-h-24 bg-white text-[#0e0f0c]" />
                      <Textarea value={judgeDraft.personality || ''} onChange={(e) => setJudgeDraft({ ...judgeDraft, personality: e.target.value })} placeholder="Personality and review style" className="min-h-24 bg-white text-[#0e0f0c]" />
                      <label className="flex items-center gap-3 rounded-[18px] bg-white/8 p-3 text-sm font-bold">
                        <input
                          type="checkbox"
                          checked={judgeDraft.is_default_pool !== false}
                          onChange={(e) => setJudgeDraft({ ...judgeDraft, is_default_pool: e.target.checked })}
                          className="size-4 accent-[#9fe870]"
                        />
                        Available for future evaluations
                      </label>
                      <div className="flex gap-3">
                        <Button onClick={saveJudge} disabled={saving} className="flex-1">
                          <Save className="size-4" />
                          Save reviewer
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setJudgeDraft({})} className="bg-white text-[#0e0f0c]">
                          Clear
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-2 text-2xl font-black">{value}</div>
    </div>
  )
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`mb-2 flex w-full items-center gap-3 rounded-[18px] px-4 py-3 text-left text-sm font-black transition ${active ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'}`}
    >
      {icon}
      {label}
    </button>
  )
}

function SectionHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 className="text-3xl font-black">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

function ChoiceBlock({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return (
    <div className="rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <div className="mt-1 text-xl font-black">{value}</div>
      <div className="mt-4">{children}</div>
    </div>
  )
}

function SelectLike({ value, options, onChange }: { value: string; options: Array<{ id: string; label: string }>; onChange: (id: string) => void }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-11 w-full rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>{option.label}</option>
      ))}
    </select>
  )
}

function ToggleCard({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`rounded-[24px] border p-4 text-left transition ${checked ? 'border-[#9fe870] bg-[#e2f6d5]' : 'border-transparent bg-[#fbfcf8] hover:bg-[#f2fde8]'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="text-base font-black">{title}</div>
        {checked ? <CheckCircle2 className="size-5 text-[#163300]" /> : <Sparkles className="size-5 text-[#454745]" />}
      </div>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{description}</p>
    </button>
  )
}

function LibrarySelect<T extends { name: string; source_type: string; is_default: boolean }>({
  items,
  activeId,
  idKey,
  onSelect,
}: {
  items: T[]
  activeId: string
  idKey: keyof T
  onSelect: (item: T) => void
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {items.map((item) => {
        const id = String(item[idKey])
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(item)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-black transition ${activeId === id ? 'bg-[#0e0f0c] text-white' : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'}`}
          >
            {item.name}
            {item.source_type === 'system'
              ? <span className="ml-2 text-[#9fe870]">System</span>
              : item.is_default
                ? <span className="ml-2 text-[#9fe870]">Default</span>
                : null}
          </button>
        )
      })}
    </div>
  )
}

function EditableHeader({
  name,
  description,
  onName,
  onDescription,
  disabled,
}: {
  name: string
  description: string
  onName: (value: string) => void
  onDescription: (value: string) => void
  disabled: boolean
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <Input value={name} onChange={(e) => onName(e.target.value)} disabled={disabled} className="h-12 rounded-2xl font-black" />
      <Input value={description} onChange={(e) => onDescription(e.target.value)} disabled={disabled} className="h-12 rounded-2xl font-semibold" placeholder="Description" />
    </div>
  )
}

function MetricEditor({
  metric,
  disabled,
  onChange,
  onRemove,
}: {
  metric: EvaluationMetric
  disabled: boolean
  onChange: (metric: EvaluationMetric) => void
  onRemove: () => void
}) {
  return (
    <div className="grid gap-3 rounded-[24px] bg-[#fbfcf8] p-4 xl:grid-cols-[220px_minmax(0,1fr)_110px_44px]">
      <Input value={metric.name} disabled={disabled} onChange={(e) => onChange({ ...metric, name: e.target.value })} className="h-11 rounded-2xl font-black" />
      <Input value={metric.description} disabled={disabled} onChange={(e) => onChange({ ...metric, description: e.target.value })} className="h-11 rounded-2xl font-semibold" />
      <Input type="number" value={metric.weight} disabled={disabled} onChange={(e) => onChange({ ...metric, weight: Number(e.target.value) })} className="h-11 rounded-2xl font-black" />
      <Button type="button" variant="outline" disabled={disabled} onClick={onRemove} className="h-11 px-0">
        <Trash2 className="size-4" />
      </Button>
    </div>
  )
}

function EmptyPanel({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-[24px] bg-[#fbfcf8] p-5">
      <div className="text-lg font-black">{title}</div>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{description}</p>
    </div>
  )
}
