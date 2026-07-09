'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Plus, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { supabase } from '@/lib/supabase'
import type { ComparisonTrack } from '@/lib/workspace/comparison-track'
import { COMPARISON_TRACKS } from '@/lib/workspace/comparison-track'
import { formatJudgeDisplayName, formatJudgeSubtitle, sortJudgesById } from '@/lib/evaluation/judge-utils'
import type { Judge, JudgeAuthoringMode } from '@/lib/types'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import {
  AdminOperationsEmptyState,
  AdminOperationsHero,
  AdminOperationsPanel,
  AdminOperationsShell,
  AdminOperationsSplitLayout,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'

type JudgeEditorState = {
  judge_id: string
  name: string
  role_label: string
  title: string
  firm: string
  expertise: string
  personality: string
  investment_strategy: string
  years_in_vc: string
  age: string
  gender: string
  education: string
  comparison_tracks: ComparisonTrack[]
  strictness: string
  risk_tolerance: string
  experience_level: string
  industry_focus: string
  status: 'active' | 'archived'
  is_default_pool: boolean
  display_order: string
  persona_type: 'synthetic' | 'imported' | 'legacy'
  authoring_mode: JudgeAuthoringMode
  prompt_override: string
  form_notes: string
}

type SaveMode = 'create' | 'edit'

function normalizeTraits(judge: Judge | null | undefined) {
  const traits = judge?.traits || {
    strictness: 3,
    risk_tolerance: 3,
    industry_focus: [],
    experience_level: 3,
  }

  return {
    strictness: String(traits.strictness ?? 3),
    risk_tolerance: String(traits.risk_tolerance ?? 3),
    experience_level: String(traits.experience_level ?? 3),
    industry_focus: Array.isArray(traits.industry_focus) ? traits.industry_focus.join(', ') : '',
    authoring_mode: (traits.authoring_mode === 'prompt' ? 'prompt' : 'form') as JudgeAuthoringMode,
    prompt_override: typeof traits.prompt_override === 'string' ? traits.prompt_override : '',
    form_notes: typeof traits.form_notes === 'string' ? traits.form_notes : '',
  }
}

function buildEditorState(judge: Judge | null | undefined, nextJudgeId: string): JudgeEditorState {
  const traits = normalizeTraits(judge)

  return {
    judge_id: judge?.judge_id || nextJudgeId,
    name: judge?.name || '',
    role_label: judge?.role_label || '',
    title: judge?.title || '',
    firm: judge?.firm || '',
    expertise: judge?.expertise || '',
    personality: judge?.personality || '',
    investment_strategy: judge?.investment_strategy || '',
    years_in_vc: judge?.years_in_vc ? String(judge.years_in_vc) : '',
    age: judge?.age ? String(judge.age) : '',
    gender: judge?.gender || '',
    education: judge?.education || '',
    comparison_tracks: judge?.comparison_tracks && judge.comparison_tracks.length > 0
      ? judge.comparison_tracks
      : ['Others'],
    strictness: traits.strictness,
    risk_tolerance: traits.risk_tolerance,
    experience_level: traits.experience_level,
    industry_focus: traits.industry_focus,
    status: judge?.status === 'archived' ? 'archived' : 'active',
    is_default_pool: Boolean(judge?.is_default_pool),
    display_order: typeof judge?.display_order === 'number' ? String(judge.display_order) : '',
    persona_type: judge?.persona_type === 'synthetic' || judge?.persona_type === 'imported' || judge?.persona_type === 'legacy'
      ? judge.persona_type
      : 'synthetic',
    authoring_mode: traits.authoring_mode,
    prompt_override: traits.prompt_override,
    form_notes: traits.form_notes,
  }
}

function getAuthoringMode(judge: Judge): JudgeAuthoringMode {
  return judge.traits?.authoring_mode === 'prompt' ? 'prompt' : 'form'
}

function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

function clampOneToFive(value: string, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(1, Math.min(5, Math.round(parsed)))
}

function parseIndustryFocus(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function getNextJudgeId(judges: Judge[]): string {
  const maxNumericId = judges.reduce((maxValue, judge) => {
    const match = judge.judge_id.match(/^J(\d+)$/i)
    const numericId = match ? Number(match[1]) : 0
    return Math.max(maxValue, numericId)
  }, 0)

  return `J${maxNumericId + 1}`
}

export default function JudgesAdminPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [judges, setJudges] = useState<Judge[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedJudgeId, setSelectedJudgeId] = useState<string | null>(null)
  const [saveMode, setSaveMode] = useState<SaveMode>('edit')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editor, setEditor] = useState<JudgeEditorState>(() =>
    buildEditorState(undefined, 'J1')
  )

  const selectedJudge = useMemo(
    () => judges.find((judge) => judge.judge_id === selectedJudgeId) || null,
    [judges, selectedJudgeId]
  )

  const nextJudgeId = useMemo(() => getNextJudgeId(judges), [judges])

  const stats = useMemo(() => {
    const promptModeCount = judges.filter((judge) => getAuthoringMode(judge) === 'prompt').length
    const defaultPoolCount = judges.filter((judge) => judge.status !== 'archived' && judge.is_default_pool).length
    const legacyCount = judges.filter((judge) => judge.persona_type === 'legacy').length
    const trackCount = new Set(
      judges.flatMap((judge) => judge.comparison_tracks && judge.comparison_tracks.length > 0
        ? judge.comparison_tracks
        : ['Others'])
    ).size
    const workloadTotal = judges.reduce((sum, judge) => sum + (judge.current_workload || 0), 0)

    return {
      total: judges.length,
      promptModeCount,
      formModeCount: judges.length - promptModeCount,
      defaultPoolCount,
      legacyCount,
      trackCount,
      avgWorkload: judges.length ? Number((workloadTotal / judges.length).toFixed(1)) : 0,
    }
  }, [judges])

  const filteredJudges = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) return judges

    return judges.filter((judge) => {
      const searchFields = [
        judge.judge_id,
        judge.name,
        judge.role_label || '',
        judge.title || '',
        judge.firm || '',
        judge.expertise || '',
        judge.personality || '',
      ]

      return searchFields.some((value) => value.toLowerCase().includes(query))
    })
  }, [judges, searchTerm])

  const loadJudges = useCallback(async (preferredJudgeId?: string | null) => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('judges')
        .select('*')
        .order('judge_id')

      if (error) {
        throw error
      }

      const sortedJudges = sortJudgesById((data || []) as Judge[])
      setJudges(sortedJudges)

      const resolvedJudgeId =
        preferredJudgeId === undefined
          ? selectedJudgeId || sortedJudges[0]?.judge_id || null
          : preferredJudgeId

      if (resolvedJudgeId) {
        const judge = sortedJudges.find((entry) => entry.judge_id === resolvedJudgeId) || null
        if (judge) {
          setSelectedJudgeId(judge.judge_id)
          setSaveMode('edit')
          setEditor(buildEditorState(judge, getNextJudgeId(sortedJudges)))
        } else {
          setSelectedJudgeId(null)
          setSaveMode('create')
          setEditor(buildEditorState(undefined, getNextJudgeId(sortedJudges)))
        }
      } else {
        setSelectedJudgeId(null)
        setSaveMode('create')
        setEditor(buildEditorState(undefined, getNextJudgeId(sortedJudges)))
      }
    } catch (error) {
      console.error('Error fetching judges:', error)
      toast.error('Failed to load judges')
    } finally {
      setLoading(false)
    }
  }, [selectedJudgeId])

  useEffect(() => {
    if (!authorized) return
    void loadJudges()
  }, [authorized, loadJudges])

  const selectJudge = (judge: Judge) => {
    setSelectedJudgeId(judge.judge_id)
    setSaveMode('edit')
    setEditor(buildEditorState(judge, nextJudgeId))
  }

  const openEditorForJudge = (judge: Judge) => {
    selectJudge(judge)
    setEditorOpen(true)
  }

  const startCreateJudge = () => {
    setSelectedJudgeId(null)
    setSaveMode('create')
    setEditor(buildEditorState(undefined, nextJudgeId))
    setEditorOpen(true)
  }

  const resetEditor = () => {
    if (saveMode === 'edit' && selectedJudge) {
      setEditor(buildEditorState(selectedJudge, nextJudgeId))
      return
    }

    setEditor(buildEditorState(undefined, nextJudgeId))
  }

  const updateEditor = <K extends keyof JudgeEditorState>(key: K, value: JudgeEditorState[K]) => {
    setEditor((current) => ({ ...current, [key]: value }))
  }

  const toggleTrack = (track: ComparisonTrack) => {
    setEditor((current) => {
      const alreadySelected = current.comparison_tracks.includes(track)
      const nextTracks = alreadySelected
        ? current.comparison_tracks.filter((entry) => entry !== track)
        : [...current.comparison_tracks, track]

      return {
        ...current,
        comparison_tracks: nextTracks.length > 0 ? nextTracks : ['Others'],
      }
    })
  }

  const handleSave = async () => {
    const name = editor.name.trim()
    const judgeId = editor.judge_id.trim().toUpperCase()
    const promptOverride = editor.prompt_override.trim()

    if (!name) {
      toast.error('Judge name is required')
      return
    }

    if (!judgeId) {
      toast.error('Judge ID is required')
      return
    }

    if (!/^J\d+$/i.test(judgeId)) {
      toast.error('Judge ID should follow the J<number> format')
      return
    }

    if (saveMode === 'create' && judges.some((judge) => judge.judge_id === judgeId)) {
      toast.error('Judge ID already exists')
      return
    }

    if (editor.authoring_mode === 'prompt' && !promptOverride) {
      toast.error('Advanced instructions require evaluator-specific text')
      return
    }

    const existingJudge = saveMode === 'edit' ? selectedJudge : null

    const traits = {
      ...(existingJudge?.traits || {}),
      strictness: clampOneToFive(editor.strictness, 3),
      risk_tolerance: clampOneToFive(editor.risk_tolerance, 3),
      experience_level: clampOneToFive(editor.experience_level, 3),
      industry_focus: parseIndustryFocus(editor.industry_focus),
      authoring_mode: editor.authoring_mode,
      prompt_override: editor.authoring_mode === 'prompt' ? promptOverride : undefined,
      form_notes: editor.form_notes.trim() || undefined,
    }

    const payload = {
      ...(existingJudge || {}),
      judge_id: judgeId,
      name,
      role_label: editor.role_label.trim() || null,
      title: editor.title.trim() || null,
      firm: editor.firm.trim() || null,
      expertise: editor.expertise.trim() || null,
      personality: editor.personality.trim() || null,
      investment_strategy: editor.investment_strategy.trim() || null,
      years_in_vc: parseOptionalNumber(editor.years_in_vc),
      age: parseOptionalNumber(editor.age),
      gender: editor.gender.trim() || null,
      education: editor.education.trim() || null,
      comparison_tracks: editor.comparison_tracks,
      current_workload: existingJudge?.current_workload || 0,
      status: editor.status,
      is_default_pool: editor.is_default_pool,
      display_order: parseOptionalNumber(editor.display_order),
      persona_type: editor.persona_type,
      traits,
    }

    setSaving(true)
    try {
      if (saveMode === 'create') {
        const { error } = await supabase.from('judges').insert(payload)
        if (error) {
          throw error
        }
        toast.success(`Created ${judgeId}`)
      } else {
        const { error } = await supabase
          .from('judges')
          .update(payload)
          .eq('judge_id', selectedJudgeId)

        if (error) {
          throw error
        }
        toast.success(`Saved ${judgeId}`)
      }

      await loadJudges(judgeId)
      setEditorOpen(false)
    } catch (error) {
      console.error('Error saving judge:', error)
      toast.error('Failed to save judge')
    } finally {
      setSaving(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening judges" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading judges" />
  }

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Admin judge library"
        title="Judges"
        description="Review, search, and edit reviewer personas from one shared library."
        actions={
          <div className="grid gap-4 xl:grid-cols-[minmax(340px,0.9fr)_auto] xl:items-center">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              <Input
                placeholder="Search judge, firm, expertise"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="h-12 rounded-full pl-11 font-semibold"
              />
            </div>

            <Button onClick={startCreateJudge} className="h-12 rounded-full px-5 font-black">
              <Plus className="size-4" />
              New judge
            </Button>
          </div>
        }
      >
        <AdminOperationsStats
          items={[
            { label: 'Judges', value: stats.total },
            { label: 'Default pool', value: stats.defaultPoolCount, tone: 'success' },
            { label: 'Legacy', value: stats.legacyCount, tone: 'warning' },
            { label: 'Tracks', value: stats.trackCount },
            { label: 'Avg workload', value: stats.avgWorkload },
          ]}
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
        />
      </AdminOperationsHero>

      <AdminOperationsSplitLayout
        sidebar={
          <AdminOperationsPanel className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">Library</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">{filteredJudges.length} visible</p>
              </div>
              <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                {judges.length} total
              </Badge>
            </div>

            <div className="mt-5 max-h-[calc(100vh-210px)] space-y-3 overflow-y-auto pr-1">
              {filteredJudges.length === 0 ? (
                <AdminOperationsEmptyState
                  title="No judges match this search"
                  description="Try another search term or create a new reviewer persona."
                />
              ) : (
                filteredJudges.map((judge) => {
                  const isSelected = judge.judge_id === selectedJudgeId
                  const authoringMode = getAuthoringMode(judge)
                  const tracks = judge.comparison_tracks && judge.comparison_tracks.length > 0
                    ? judge.comparison_tracks
                    : ['Others']

                  return (
                    <button
                      key={judge.judge_id}
                      type="button"
                      onClick={() => selectJudge(judge)}
                      className={`w-full rounded-[22px] border p-4 text-left transition ${
                        isSelected
                          ? 'border-[#163300] bg-[#e2f6d5]'
                          : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-base font-black">{formatJudgeDisplayName(judge)}</div>
                          <div className="mt-1 text-xs font-bold text-[#454745]">{judge.judge_id}</div>
                        </div>
                        <Badge variant={authoringMode === 'prompt' ? 'secondary' : 'outline'} className="rounded-full px-2.5 py-1 text-[11px] font-black">
                          {authoringMode === 'prompt' ? 'Advanced' : 'Profile'}
                        </Badge>
                      </div>
                      <div className="mt-3 line-clamp-2 text-sm font-semibold leading-6 text-[#454745]">
                        {formatJudgeSubtitle(judge) || judge.expertise || 'No role details set'}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {judge.is_default_pool ? (
                          <Badge className="rounded-full bg-[#e2f6d5] px-2.5 py-1 text-[11px] font-black text-[#163300] hover:bg-[#e2f6d5]">
                            Default
                          </Badge>
                        ) : null}
                        {judge.persona_type === 'legacy' ? (
                          <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[11px] font-black">
                            Legacy
                          </Badge>
                        ) : null}
                        {tracks.slice(0, 3).map((track) => (
                          <Badge key={track} variant="outline" className="rounded-full px-2.5 py-1 text-[11px] font-black">
                            {track}
                          </Badge>
                        ))}
                        {tracks.length > 3 ? (
                          <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[11px] font-black">
                            +{tracks.length - 3}
                          </Badge>
                        ) : null}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </AdminOperationsPanel>
        }
        detail={
          <AdminOperationsPanel className="p-6">
            {selectedJudge ? (
              <div className="space-y-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                        {selectedJudge.judge_id}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full px-3 py-1 font-black">
                        {getAuthoringMode(selectedJudge) === 'prompt' ? 'Advanced instructions' : 'Profile builder'}
                      </Badge>
                    </div>
                    <h2 className="mt-4 text-4xl font-black leading-none tracking-normal">{formatJudgeDisplayName(selectedJudge)}</h2>
                    <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                      {formatJudgeSubtitle(selectedJudge) || 'No title or firm set'}
                    </p>
                  </div>
                  <Button variant="outline" onClick={() => openEditorForJudge(selectedJudge)} className="h-12 rounded-full px-5 font-black">
                    Edit judge
                  </Button>
                </div>

                <div className="grid gap-3 md:grid-cols-5">
                  <ProfileMetric label="Workload" value={selectedJudge.current_workload || 0} />
                  <ProfileMetric label="Default" value={selectedJudge.is_default_pool ? 'Yes' : 'No'} />
                  <ProfileMetric label="Years VC" value={selectedJudge.years_in_vc || '-'} />
                  <ProfileMetric label="Strictness" value={selectedJudge.traits?.strictness ?? 3} />
                  <ProfileMetric label="Risk" value={selectedJudge.traits?.risk_tolerance ?? 3} />
                </div>

                <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                  <div className="space-y-5">
                    <InfoPanel title="Expertise" value={selectedJudge.expertise || 'No expertise set.'} />
                    <InfoPanel title="Personality" value={selectedJudge.personality || 'No personality set.'} />
                    <InfoPanel title="Investment strategy" value={selectedJudge.investment_strategy || 'No investment strategy set.'} />
                  </div>

                  <div className="space-y-5">
                    <section className="rounded-[24px] bg-[#fbfcf8] p-5">
                      <h3 className="text-lg font-black">Track fit</h3>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {(selectedJudge.comparison_tracks && selectedJudge.comparison_tracks.length > 0
                          ? selectedJudge.comparison_tracks
                          : ['Others']
                        ).map((track) => (
                          <Badge key={track} className="rounded-full bg-[#e2f6d5] px-3 py-1 font-black text-[#163300] hover:bg-[#e2f6d5]">
                            {track}
                          </Badge>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-[24px] bg-[#0e0f0c] p-5 text-white">
                      <h3 className="text-lg font-black">Behavior profile</h3>
                      <div className="mt-5 space-y-4">
                        <TraitBar label="Strictness" value={selectedJudge.traits?.strictness ?? 3} />
                        <TraitBar label="Risk tolerance" value={selectedJudge.traits?.risk_tolerance ?? 3} />
                        <TraitBar label="Experience" value={selectedJudge.traits?.experience_level ?? 3} />
                      </div>
                    </section>

                    <InfoPanel
                      title="Industry focus"
                      value={Array.isArray(selectedJudge.traits?.industry_focus) && selectedJudge.traits.industry_focus.length > 0
                        ? selectedJudge.traits.industry_focus.join(', ')
                        : 'No focused industries set.'}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid min-h-[480px] place-items-center rounded-[24px] bg-[#fbfcf8] p-8 text-center">
                <div>
                  <h2 className="text-2xl font-black">No judge selected</h2>
                  <p className="mt-2 text-sm font-semibold text-[#454745]">Select a judge from the library or create a new persona.</p>
                  <Button onClick={startCreateJudge} className="mt-5 rounded-full font-black">
                    New judge
                  </Button>
                </div>
              </div>
            )}
          </AdminOperationsPanel>
        }
      />

      {editorOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/55 p-4 backdrop-blur-sm sm:p-6">
          <section className="flex max-h-[92vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
            <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.10)] p-6">
              <div>
                <p className="text-xs font-black uppercase text-[#454745]">{saveMode === 'create' ? 'Create persona' : 'Edit persona'}</p>
                <h2 className="mt-2 text-3xl font-black leading-tight">{saveMode === 'create' ? 'New judge' : editor.name || selectedJudgeId}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close judge editor"
                className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5]"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="space-y-6">
                  <EditorSection title="Profile" subtitle="Identity and visible reviewer background.">
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field label="Judge ID" htmlFor="judge-id">
                        <Input id="judge-id" value={editor.judge_id} onChange={(event) => updateEditor('judge_id', event.target.value)} disabled={saveMode === 'edit'} />
                      </Field>
                      <Field label="Name" htmlFor="judge-name">
                        <Input id="judge-name" value={editor.name} onChange={(event) => updateEditor('name', event.target.value)} />
                      </Field>
                      <Field label="Role label" htmlFor="judge-role-label">
                        <Input id="judge-role-label" value={editor.role_label} onChange={(event) => updateEditor('role_label', event.target.value)} placeholder="Early-Stage Vision Investor" />
                      </Field>
                      <Field label="Title" htmlFor="judge-title">
                        <Input id="judge-title" value={editor.title} onChange={(event) => updateEditor('title', event.target.value)} />
                      </Field>
                      <Field label="Firm" htmlFor="judge-firm">
                        <Input id="judge-firm" value={editor.firm} onChange={(event) => updateEditor('firm', event.target.value)} />
                      </Field>
                      <Field label="Expertise" htmlFor="judge-expertise">
                        <Input id="judge-expertise" value={editor.expertise} onChange={(event) => updateEditor('expertise', event.target.value)} placeholder="AI, fintech, healthcare" />
                      </Field>
                      <Field label="Personality" htmlFor="judge-personality">
                        <Input id="judge-personality" value={editor.personality} onChange={(event) => updateEditor('personality', event.target.value)} placeholder="Analytical, skeptical, founder-friendly" />
                      </Field>
                    </div>
                    <Field label="Investment strategy" htmlFor="judge-investment-strategy">
                      <Textarea id="judge-investment-strategy" value={editor.investment_strategy} onChange={(event) => updateEditor('investment_strategy', event.target.value)} rows={4} />
                    </Field>
                  </EditorSection>

                  <EditorSection title="Behavior" subtitle="Controls matching and prompt tone for evaluation runs.">
                    <div className="grid gap-4 md:grid-cols-3">
                      <Field label="Strictness" htmlFor="strictness">
                        <Input id="strictness" value={editor.strictness} onChange={(event) => updateEditor('strictness', event.target.value)} />
                      </Field>
                      <Field label="Risk tolerance" htmlFor="risk-tolerance">
                        <Input id="risk-tolerance" value={editor.risk_tolerance} onChange={(event) => updateEditor('risk_tolerance', event.target.value)} />
                      </Field>
                      <Field label="Experience" htmlFor="experience-level">
                        <Input id="experience-level" value={editor.experience_level} onChange={(event) => updateEditor('experience_level', event.target.value)} />
                      </Field>
                    </div>
                    <Field label="Industry focus" htmlFor="industry-focus">
                      <Input id="industry-focus" value={editor.industry_focus} onChange={(event) => updateEditor('industry_focus', event.target.value)} placeholder="Comma-separated industries" />
                    </Field>
                  </EditorSection>

                  <EditorSection title="Pool" subtitle="Controls whether this judge appears in the default reviewer pool.">
                    <div className="grid gap-4 md:grid-cols-3">
                      <Field label="Status" htmlFor="judge-status">
                        <div className="flex gap-2">
                          {(['active', 'archived'] as JudgeEditorState['status'][]).map((status) => (
                            <Button
                              key={status}
                              type="button"
                              variant={editor.status === status ? 'default' : 'outline'}
                              onClick={() => updateEditor('status', status)}
                              className="rounded-full font-black capitalize"
                            >
                              {status}
                            </Button>
                          ))}
                        </div>
                      </Field>
                      <Field label="Default pool" htmlFor="judge-default-pool">
                        <Button
                          id="judge-default-pool"
                          type="button"
                          variant={editor.is_default_pool ? 'default' : 'outline'}
                          onClick={() => updateEditor('is_default_pool', !editor.is_default_pool)}
                          className="rounded-full font-black"
                        >
                          {editor.is_default_pool ? 'Included' : 'Not included'}
                        </Button>
                      </Field>
                      <Field label="Display order" htmlFor="judge-display-order">
                        <Input id="judge-display-order" value={editor.display_order} onChange={(event) => updateEditor('display_order', event.target.value)} placeholder="1" />
                      </Field>
                    </div>
                    <Field label="Persona type" htmlFor="judge-persona-type">
                      <div className="flex flex-wrap gap-2">
                        {(['synthetic', 'imported', 'legacy'] as JudgeEditorState['persona_type'][]).map((personaType) => (
                          <Button
                            key={personaType}
                            type="button"
                            variant={editor.persona_type === personaType ? 'default' : 'outline'}
                            onClick={() => updateEditor('persona_type', personaType)}
                            className="rounded-full font-black capitalize"
                          >
                            {personaType}
                          </Button>
                        ))}
                      </div>
                    </Field>
                  </EditorSection>

                  <EditorSection title="Evaluator instructions" subtitle="Use the profile builder by default. Add advanced instructions only when this evaluator needs special behavior.">
                    <div className="flex flex-wrap gap-2">
                      {(['form', 'prompt'] as JudgeAuthoringMode[]).map((mode) => {
                        const selected = editor.authoring_mode === mode
                        return (
                          <Button
                            key={mode}
                            type="button"
                            variant={selected ? 'default' : 'outline'}
                            onClick={() => updateEditor('authoring_mode', mode)}
                            className="rounded-full font-black"
                          >
                            {mode === 'form' ? 'Profile builder' : 'Advanced instructions'}
                          </Button>
                        )
                      })}
                    </div>
                    {editor.authoring_mode === 'prompt' ? (
                      <Field label="Advanced evaluator instructions" htmlFor="prompt-override">
                        <Textarea
                          id="prompt-override"
                          value={editor.prompt_override}
                          onChange={(event) => updateEditor('prompt_override', event.target.value)}
                          rows={10}
                          className="font-mono text-sm"
                        />
                      </Field>
                    ) : null}
                    <Field label="Internal notes" htmlFor="form-notes">
                      <Textarea id="form-notes" value={editor.form_notes} onChange={(event) => updateEditor('form_notes', event.target.value)} rows={4} />
                    </Field>
                  </EditorSection>
                </div>

                <aside className="space-y-6">
                  <EditorSection title="Track coverage" subtitle="Controls where this judge appears in comparison groups.">
                    <div className="flex flex-wrap gap-2">
                      {COMPARISON_TRACKS.map((track) => {
                        const selected = editor.comparison_tracks.includes(track)
                        return (
                          <Button
                            key={track}
                            type="button"
                            variant={selected ? 'default' : 'outline'}
                            onClick={() => toggleTrack(track)}
                            className="rounded-full font-black"
                          >
                            {track}
                          </Button>
                        )
                      })}
                    </div>
                  </EditorSection>

                  <EditorSection title="Profile details" subtitle="Optional demographic/background fields.">
                    <div className="grid gap-4">
                      <Field label="Years in VC" htmlFor="judge-years">
                        <Input id="judge-years" value={editor.years_in_vc} onChange={(event) => updateEditor('years_in_vc', event.target.value)} />
                      </Field>
                      <Field label="Age" htmlFor="judge-age">
                        <Input id="judge-age" value={editor.age} onChange={(event) => updateEditor('age', event.target.value)} />
                      </Field>
                      <Field label="Gender" htmlFor="judge-gender">
                        <Input id="judge-gender" value={editor.gender} onChange={(event) => updateEditor('gender', event.target.value)} />
                      </Field>
                      <Field label="Education" htmlFor="judge-education">
                        <Input id="judge-education" value={editor.education} onChange={(event) => updateEditor('education', event.target.value)} />
                      </Field>
                    </div>
                  </EditorSection>
                </aside>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-[rgba(14,15,12,0.10)] p-5">
              <Button variant="outline" onClick={resetEditor} disabled={saving} className="rounded-full font-black">
                Reset
              </Button>
              <Button onClick={handleSave} disabled={saving} className="rounded-full font-black">
                {saving ? 'Saving...' : saveMode === 'create' ? 'Create judge' : 'Save changes'}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </AdminOperationsShell>
  )
}

function ProfileMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-2 text-2xl font-black">{value}</div>
    </div>
  )
}

function InfoPanel({ title, value }: { title: string; value: string }) {
  return (
    <section className="rounded-[24px] bg-[#fbfcf8] p-5">
      <h3 className="text-sm font-black uppercase text-[#454745]">{title}</h3>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">{value}</p>
    </section>
  )
}

function TraitBar({ label, value }: { label: string; value: number }) {
  const normalized = Math.max(1, Math.min(5, Number(value) || 3))
  const width = `${(normalized / 5) * 100}%`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm font-black">
        <span>{label}</span>
        <span className="text-[#9fe870]">{normalized}/5</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-[#9fe870]" style={{ width }} />
      </div>
    </div>
  )
}

function EditorSection({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <section className="rounded-[24px] bg-[#fbfcf8] p-5">
      <h3 className="text-lg font-black">{title}</h3>
      <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{subtitle}</p>
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  )
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: ReactNode
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-sm font-black">
        {label}
      </Label>
      {children}
    </div>
  )
}
