'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pencil, Plus, Save, X } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'
import { TeamSettingsPanel, type TeamSettingsCohort, type TeamSettingsTab } from '@/components/teams/team-settings-panel'
import {
  EmptyState,
  Panel,
  SectionHeader,
  StatePill,
  TeamDetailShell,
  TeamNotFound,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

type JudgeAuthoringMode = 'form' | 'prompt'

type JudgeForm = {
  source_judge_id?: string
  name: string
  role_label: string
  title: string
  firm: string
  expertise: string
  years_in_vc: string
  investment_strategy: string
  personality: string
  strictness: string
  risk_tolerance: string
  experience_level: string
  industry_focus: string
  authoring_mode: JudgeAuthoringMode
  prompt_override: string
}

type SettingsSection = Exclude<TeamSettingsTab, 'workflow'> | 'ai'

const emptyJudgeForm: JudgeForm = {
  source_judge_id: undefined,
  name: '',
  role_label: '',
  title: '',
  firm: '',
  expertise: '',
  years_in_vc: '',
  investment_strategy: '',
  personality: '',
  strictness: '3',
  risk_tolerance: '3',
  experience_level: '3',
  industry_focus: '',
  authoring_mode: 'form',
  prompt_override: '',
}

const settingsSections: Array<{ key: SettingsSection; label: string; description: string }> = [
  { key: 'rubric', label: 'Rubrics', description: 'Scoring criteria, weights, and active rubric.' },
  { key: 'prompt', label: 'AI instructions', description: 'Evaluator prompt and scoring guidance.' },
  { key: 'ai', label: 'AI evaluators', description: 'System and custom evaluator profiles.' },
]

export default function TeamSettingsPage() {
  const {
    cohort,
    cohortLoading,
    setCohort,
    cohortId,
    aiEvaluators,
    aiEvaluatorsLoading,
    loadAiEvaluators,
  } = useTeamWorkspace()
  const [judgeForm, setJudgeForm] = useState<JudgeForm>(emptyJudgeForm)
  const [creatingJudge, setCreatingJudge] = useState(false)
  const [activeSection, setActiveSection] = useState<SettingsSection>('rubric')
  const [editingCustomJudgeId, setEditingCustomJudgeId] = useState<string | null>(null)

  useEffect(() => {
    void loadAiEvaluators()
  }, [loadAiEvaluators])

  const evaluatorSummary = useMemo(() => {
    const custom = aiEvaluators.filter((judge) => judge.source === 'custom').length
    const system = aiEvaluators.filter((judge) => judge.source === 'system').length
    return { custom, system, total: aiEvaluators.length }
  }, [aiEvaluators])

  const teamSettingsTab: TeamSettingsTab | null =
    activeSection === 'rubric' || activeSection === 'prompt'
      ? activeSection
      : null

  const updateCohort = (updated: TeamSettingsCohort) => {
    setCohort((current) => current ? { ...current, ...updated } : current)
  }

  const saveJudge = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!judgeForm.name.trim()) return
    if (judgeForm.authoring_mode === 'prompt' && !judgeForm.prompt_override.trim()) {
      toast.error('Advanced instructions require evaluator-specific text')
      return
    }

    setCreatingJudge(true)
    try {
      const isEditing = Boolean(editingCustomJudgeId)
      const res = await authFetch(`/api/cohorts/${cohortId}/ai-evaluators`, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isEditing ? 'update_profile' : undefined,
          custom_judge_id: editingCustomJudgeId,
          ...judgeForm,
          years_in_vc: judgeForm.years_in_vc ? Number(judgeForm.years_in_vc) : null,
          strictness: Number(judgeForm.strictness || 3),
          risk_tolerance: Number(judgeForm.risk_tolerance || 3),
          experience_level: Number(judgeForm.experience_level || 3),
          industry_focus: judgeForm.industry_focus,
          prompt_override: judgeForm.authoring_mode === 'prompt' ? judgeForm.prompt_override : null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || `Failed to ${isEditing ? 'update' : 'create'} AI evaluator`)
      toast.success(isEditing ? 'AI evaluator updated' : 'AI evaluator created')
      setJudgeForm(emptyJudgeForm)
      setEditingCustomJudgeId(null)
      await loadAiEvaluators(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save AI evaluator')
    } finally {
      setCreatingJudge(false)
    }
  }

  const copySystemJudge = (judge: {
    reviewer_id: string
    name: string
    role_label?: string | null
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    investment_strategy?: string | null
    personality?: string | null
    strictness?: number | null
    risk_tolerance?: number | null
    experience_level?: number | null
    industry_focus?: string[] | null
    authoring_mode?: JudgeAuthoringMode | null
    prompt_override?: string | null
  }) => {
    setEditingCustomJudgeId(null)
    setJudgeForm({
      source_judge_id: judge.reviewer_id,
      name: `${judge.name} (custom)`,
      role_label: judge.role_label ?? '',
      title: judge.title ?? '',
      firm: judge.firm ?? '',
      expertise: judge.expertise ?? '',
      years_in_vc: judge.years_in_vc == null ? '' : String(judge.years_in_vc),
      investment_strategy: judge.investment_strategy ?? '',
      personality: judge.personality ?? '',
      strictness: String(judge.strictness ?? 3),
      risk_tolerance: String(judge.risk_tolerance ?? 3),
      experience_level: String(judge.experience_level ?? 3),
      industry_focus: Array.isArray(judge.industry_focus) && judge.industry_focus.length > 0
        ? judge.industry_focus.join(', ')
        : judge.expertise ?? '',
      authoring_mode: judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
      prompt_override: judge.prompt_override ?? '',
    })
  }

  const editCustomJudge = (judge: {
    custom_judge_id?: string
    name: string
    role_label?: string | null
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    investment_strategy?: string | null
    personality?: string | null
    strictness?: number | null
    risk_tolerance?: number | null
    experience_level?: number | null
    industry_focus?: string[] | null
    authoring_mode?: JudgeAuthoringMode | null
    prompt_override?: string | null
  }) => {
    if (!judge.custom_judge_id) return
    setEditingCustomJudgeId(judge.custom_judge_id)
    setJudgeForm({
      source_judge_id: undefined,
      name: judge.name,
      role_label: judge.role_label ?? '',
      title: judge.title ?? '',
      firm: judge.firm ?? '',
      expertise: judge.expertise ?? '',
      years_in_vc: judge.years_in_vc == null ? '' : String(judge.years_in_vc),
      investment_strategy: judge.investment_strategy ?? '',
      personality: judge.personality ?? '',
      strictness: String(judge.strictness ?? 3),
      risk_tolerance: String(judge.risk_tolerance ?? 3),
      experience_level: String(judge.experience_level ?? 3),
      industry_focus: Array.isArray(judge.industry_focus) ? judge.industry_focus.join(', ') : '',
      authoring_mode: judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
      prompt_override: judge.prompt_override ?? '',
    })
  }

  const cancelJudgeEdit = () => {
    setEditingCustomJudgeId(null)
    setJudgeForm(emptyJudgeForm)
  }

  const archiveEvaluator = async (customJudgeId?: string) => {
    if (!customJudgeId) return
    setCreatingJudge(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/ai-evaluators`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'archive', custom_judge_id: customJudgeId }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to archive evaluator')
      toast.success('AI evaluator archived')
      if (editingCustomJudgeId === customJudgeId) cancelJudgeEdit()
      await loadAiEvaluators(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to archive evaluator')
    } finally {
      setCreatingJudge(false)
    }
  }

  if (cohortLoading) return <PageLoader label="Loading settings" />
  if (!cohort) return <TeamNotFound />

  return (
    <TeamDetailShell cohort={cohort} active="settings">
      <SectionHeader
        title="Setup"
        description="Configure the rubric, AI instructions, and evaluator profiles used by this team."
      />

      <section className="space-y-4">
        <div className="rounded-[24px] border border-[rgba(14,15,12,0.12)] bg-white p-2">
          <div className="grid gap-2 md:grid-cols-3">
            {settingsSections.map((section) => (
              <button
                key={section.key}
                type="button"
                onClick={() => setActiveSection(section.key)}
                className={`rounded-[18px] px-5 py-4 text-left transition ${
                  activeSection === section.key
                    ? 'bg-[#0e0f0c] text-white'
                    : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                }`}
              >
                <span className="flex items-center justify-between gap-3 text-sm font-black">
                  {section.label}
                  {section.key === 'ai' ? (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${
                      activeSection === section.key ? 'bg-white text-[#0e0f0c]' : 'bg-white text-[#454745]'
                    }`}>
                      {evaluatorSummary.total}
                    </span>
                  ) : null}
                </span>
                <span className={`mt-1 block text-xs font-semibold leading-5 ${
                  activeSection === section.key ? 'text-[#cfd5cc]' : 'text-[#5f645d]'
                }`}>
                  {section.description}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          {teamSettingsTab ? (
            <Panel
              title={settingsSections.find((section) => section.key === activeSection)?.label}
              description={settingsSections.find((section) => section.key === activeSection)?.description}
            >
              <TeamSettingsPanel
                cohort={cohort}
                onCohortUpdate={updateCohort}
                activeTab={teamSettingsTab}
                hideTabs
              />
            </Panel>
          ) : null}

          {activeSection === 'ai' ? (
            <section className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
              <Panel
                title="AI evaluators"
                description="System and custom evaluator profiles available to this team admin."
              >
                {aiEvaluatorsLoading && aiEvaluators.length === 0 ? (
                  <EmptyState message="Loading AI evaluators..." />
                ) : aiEvaluators.length === 0 ? (
                  <EmptyState message="No AI evaluators available." />
                ) : (
                  <div className="grid gap-2">
                    {aiEvaluators.slice(0, 10).map((judge) => (
                      <article key={judge.reviewer_id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h3 className="text-base font-black">{formatJudgeDisplayName(judge)}</h3>
                            <p className="mt-1 text-sm font-semibold text-[#454745]">
                              {formatJudgeSubtitle(judge)}
                            </p>
                          </div>
                          <StatePill tone={judge.source === 'custom' ? 'good' : 'neutral'}>
                            {judge.source === 'custom' ? 'Custom' : 'System'}
                          </StatePill>
                        </div>
                        <div className="mt-3 grid gap-2 text-xs font-semibold text-[#454745] md:grid-cols-2">
                          <div>Expertise: {judge.expertise || '-'}</div>
                          <div>Experience: {judge.years_in_vc ?? '-'} years</div>
                          <div className="md:col-span-2">Strategy: {judge.investment_strategy || '-'}</div>
                          {judge.source === 'custom' ? (
                            <>
                              <div>Strictness: {judge.strictness ?? 3}/5</div>
                              <div>Risk tolerance: {judge.risk_tolerance ?? 3}/5</div>
                              <div className="md:col-span-2">
                                Focus: {Array.isArray(judge.industry_focus) && judge.industry_focus.length > 0 ? judge.industry_focus.join(', ') : '-'}
                              </div>
                            </>
                          ) : null}
                        </div>
                        {judge.source === 'custom' ? (
                          <div className="mt-3 flex flex-col gap-3 border-t border-[rgba(14,15,12,0.08)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => editCustomJudge(judge)}
                                disabled={creatingJudge}
                              >
                                <Pencil className="size-3.5" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void archiveEvaluator(judge.custom_judge_id)}
                                disabled={creatingJudge}
                              >
                                Archive
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 flex justify-end border-t border-[rgba(14,15,12,0.08)] pt-3">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => copySystemJudge(judge)}
                              disabled={creatingJudge}
                            >
                              Customize
                            </Button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel
                title={editingCustomJudgeId ? 'Edit AI evaluator' : 'Add AI evaluator'}
                description={editingCustomJudgeId ? 'Update this custom evaluator profile.' : 'Create a custom evaluator profile with saved judge metadata.'}
              >
                <form onSubmit={saveJudge} className="grid gap-3">
                  <Input
                    value={judgeForm.name}
                    onChange={(event) => setJudgeForm((current) => ({ ...current, name: event.target.value }))}
                    placeholder="Evaluator name, e.g. Maya"
                    className="h-11 rounded-[14px] font-semibold"
                    disabled={creatingJudge}
                    required
                  />
                  <Input
                    value={judgeForm.role_label}
                    onChange={(event) => setJudgeForm((current) => ({ ...current, role_label: event.target.value }))}
                    placeholder="Visible role label, e.g. Early-Stage Vision Investor"
                    className="h-11 rounded-[14px] font-semibold"
                    disabled={creatingJudge}
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input
                      value={judgeForm.title}
                      onChange={(event) => setJudgeForm((current) => ({ ...current, title: event.target.value }))}
                      placeholder="Role, e.g. Seed investor"
                      className="h-11 rounded-[14px] font-semibold"
                      disabled={creatingJudge}
                    />
                    <Input
                      value={judgeForm.firm}
                      onChange={(event) => setJudgeForm((current) => ({ ...current, firm: event.target.value }))}
                      placeholder="Firm or background"
                      className="h-11 rounded-[14px] font-semibold"
                      disabled={creatingJudge}
                    />
                  </div>
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_150px]">
                    <Input
                      value={judgeForm.expertise}
                      onChange={(event) => setJudgeForm((current) => ({ ...current, expertise: event.target.value }))}
                      placeholder="Expert industries"
                      className="h-11 rounded-[14px] font-semibold"
                      disabled={creatingJudge}
                    />
                    <Input
                      value={judgeForm.years_in_vc}
                      onChange={(event) => setJudgeForm((current) => ({ ...current, years_in_vc: event.target.value }))}
                      placeholder="Years"
                      type="number"
                      min="0"
                      className="h-11 rounded-[14px] font-semibold"
                      disabled={creatingJudge}
                    />
                  </div>
                  <Textarea
                    value={judgeForm.investment_strategy}
                    onChange={(event) => setJudgeForm((current) => ({ ...current, investment_strategy: event.target.value }))}
                    placeholder="Investment strategy and scoring preferences"
                    className="min-h-[104px] rounded-[14px] text-sm font-semibold"
                    disabled={creatingJudge}
                  />
                  <Textarea
                    value={judgeForm.personality}
                    onChange={(event) => setJudgeForm((current) => ({ ...current, personality: event.target.value }))}
                    placeholder="Evaluator personality, e.g. strict evidence-first reviewer"
                    className="min-h-[90px] rounded-[14px] text-sm font-semibold"
                    disabled={creatingJudge}
                  />
                  <div className="grid gap-3 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                    <div>
                      <h3 className="text-sm font-black text-[#0e0f0c]">Evaluator behavior</h3>
                      <p className="mt-1 text-xs font-semibold text-[#454745]">Use these to tune how this evaluator scores. Advanced instructions let you add evaluator-specific guidance.</p>
                    </div>
                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="grid gap-1">
                        <span className="text-xs font-black text-[#454745]">Strictness</span>
                        <Input
                          value={judgeForm.strictness}
                          onChange={(event) => setJudgeForm((current) => ({ ...current, strictness: event.target.value }))}
                          placeholder="1 lenient, 5 severe"
                          type="number"
                          min="1"
                          max="5"
                          className="h-11 rounded-[14px] font-semibold"
                          disabled={creatingJudge}
                        />
                        <span className="text-[11px] font-semibold text-[#6b6f69]">Higher means harsher scoring and less tolerance for weak evidence.</span>
                      </label>
                      <label className="grid gap-1">
                        <span className="text-xs font-black text-[#454745]">Risk tolerance</span>
                        <Input
                          value={judgeForm.risk_tolerance}
                          onChange={(event) => setJudgeForm((current) => ({ ...current, risk_tolerance: event.target.value }))}
                          placeholder="1 skeptical, 5 forgiving"
                          type="number"
                          min="1"
                          max="5"
                          className="h-11 rounded-[14px] font-semibold"
                          disabled={creatingJudge}
                        />
                        <span className="text-[11px] font-semibold text-[#6b6f69]">Higher gives more benefit of the doubt when claims are plausible.</span>
                      </label>
                      <label className="grid gap-1">
                        <span className="text-xs font-black text-[#454745]">Experience level</span>
                        <Input
                          value={judgeForm.experience_level}
                          onChange={(event) => setJudgeForm((current) => ({ ...current, experience_level: event.target.value }))}
                          placeholder="1 junior, 5 expert"
                          type="number"
                          min="1"
                          max="5"
                          className="h-11 rounded-[14px] font-semibold"
                          disabled={creatingJudge}
                        />
                        <span className="text-[11px] font-semibold text-[#6b6f69]">Higher makes the evaluator more domain-confident and precise.</span>
                      </label>
                    </div>
                    <label className="grid gap-1">
                      <span className="text-xs font-black text-[#454745]">Focus areas</span>
                      <Input
                        value={judgeForm.industry_focus}
                        onChange={(event) => setJudgeForm((current) => ({ ...current, industry_focus: event.target.value }))}
                        placeholder="Climate science, visual communication, public literacy"
                        className="h-11 rounded-[14px] font-semibold"
                        disabled={creatingJudge}
                      />
                      <span className="text-[11px] font-semibold text-[#6b6f69]">Comma-separated topics used for reviewer matching and prompt context.</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {(['form', 'prompt'] as JudgeAuthoringMode[]).map((mode) => (
                        <Button
                          key={mode}
                          type="button"
                          variant={judgeForm.authoring_mode === mode ? 'default' : 'outline'}
                          onClick={() => setJudgeForm((current) => ({ ...current, authoring_mode: mode }))}
                          disabled={creatingJudge}
                          className="rounded-full font-black"
                        >
                          {mode === 'form' ? 'Profile builder' : 'Advanced instructions'}
                        </Button>
                      ))}
                    </div>
                    {judgeForm.authoring_mode === 'prompt' ? (
                      <Textarea
                        value={judgeForm.prompt_override}
                        onChange={(event) => setJudgeForm((current) => ({ ...current, prompt_override: event.target.value }))}
                        placeholder="Add evaluator-specific instructions here. These are applied before the team AI instructions."
                        className="min-h-[180px] rounded-[14px] font-mono text-sm"
                        disabled={creatingJudge}
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={creatingJudge || !judgeForm.name.trim()} className="w-fit">
                      {editingCustomJudgeId ? <Save className="size-4" /> : <Plus className="size-4" />}
                      {creatingJudge ? 'Saving...' : editingCustomJudgeId ? 'Save changes' : 'Create evaluator'}
                    </Button>
                    {editingCustomJudgeId ? (
                      <Button type="button" variant="outline" onClick={cancelJudgeEdit} disabled={creatingJudge} className="w-fit">
                        <X className="size-4" />
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </form>
              </Panel>
            </section>
          ) : null}

        </div>
      </section>
    </TeamDetailShell>
  )
}
