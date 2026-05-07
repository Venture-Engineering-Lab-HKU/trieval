'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { supabase } from '@/lib/supabase'
import type { ComparisonTrack } from '@/lib/comparison-track'
import { COMPARISON_TRACKS } from '@/lib/comparison-track'
import { sortJudgesById } from '@/lib/judge-utils'
import type { Judge, JudgeAuthoringMode } from '@/lib/types'
import { useRequireRole } from '@/hooks/use-require-role'

type JudgeEditorState = {
  judge_id: string
  name: string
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
  const { checking, authorized } = useRequireRole(['admin'])
  const [judges, setJudges] = useState<Judge[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedJudgeId, setSelectedJudgeId] = useState<string | null>(null)
  const [saveMode, setSaveMode] = useState<SaveMode>('edit')
  const [editor, setEditor] = useState<JudgeEditorState>(() =>
    buildEditorState(undefined, 'J1')
  )

  const selectedJudge = useMemo(
    () => judges.find((judge) => judge.judge_id === selectedJudgeId) || null,
    [judges, selectedJudgeId]
  )

  const nextJudgeId = useMemo(() => getNextJudgeId(judges), [judges])

  const filteredJudges = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) return judges

    return judges.filter((judge) => {
      const searchFields = [
        judge.judge_id,
        judge.name,
        judge.title || '',
        judge.firm || '',
        judge.expertise || '',
        judge.personality || '',
      ]

      return searchFields.some((value) => value.toLowerCase().includes(query))
    })
  }, [judges, searchTerm])

  const loadJudges = async (preferredJudgeId?: string | null) => {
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
  }

  useEffect(() => {
    if (!authorized) return
    void loadJudges()
  }, [authorized])

  const selectJudge = (judge: Judge) => {
    setSelectedJudgeId(judge.judge_id)
    setSaveMode('edit')
    setEditor(buildEditorState(judge, nextJudgeId))
  }

  const startCreateJudge = () => {
    setSelectedJudgeId(null)
    setSaveMode('create')
    setEditor(buildEditorState(undefined, nextJudgeId))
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
      toast.error('Raw prompt is required in prompt mode')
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
    } catch (error) {
      console.error('Error saving judge:', error)
      toast.error('Failed to save judge')
    } finally {
      setSaving(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading judges...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-7xl px-6 py-8">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-[#0e0f0c]">Judge Builder</h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-600">
              Create and maintain reusable AI judge personas. Form mode uses structured judge attributes.
              Prompt mode adds a judge-specific instruction block that is injected into the evaluator.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="bg-white px-3 py-1 text-sm">
              {judges.length} judges
            </Badge>
            <Button
              onClick={startCreateJudge}
              className="bg-[#163300] text-white hover:bg-[#0e0f0c]"
            >
              New Judge
            </Button>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="border-gray-200 shadow-sm lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100vh-7rem)] lg:flex-col">
            <CardHeader className="space-y-4">
              <CardTitle className="text-lg text-[#0e0f0c]">Judge Library</CardTitle>
              <Input
                placeholder="Search by ID, name, expertise, or firm"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </CardHeader>
            <CardContent className="space-y-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-2">
              {filteredJudges.length === 0 ? (
                <p className="text-sm text-gray-500">No judges match the current search.</p>
              ) : (
                filteredJudges.map((judge) => {
                  const isSelected = judge.judge_id === selectedJudgeId
                  const authoringMode = getAuthoringMode(judge)

                  return (
                    <button
                      key={judge.judge_id}
                      type="button"
                      onClick={() => selectJudge(judge)}
                      className={`w-full rounded-xl border px-4 py-4 text-left transition ${
                        isSelected
                          ? 'border-[#163300] bg-[#f4fbfb]'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-[#0e0f0c]">{judge.name}</div>
                          <div className="mt-1 text-xs text-gray-500">{judge.judge_id}</div>
                        </div>
                        <Badge variant="outline">
                          {authoringMode === 'prompt' ? 'Prompt' : 'Form'}
                        </Badge>
                      </div>
                      <div className="mt-3 space-y-1 text-sm text-gray-600">
                        <p>{judge.title || 'No title set'}</p>
                        <p>{judge.firm || 'No firm set'}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(judge.comparison_tracks && judge.comparison_tracks.length > 0
                          ? judge.comparison_tracks
                          : ['Others']
                        ).map((track) => (
                          <Badge key={track} variant="secondary">
                            {track}
                          </Badge>
                        ))}
                      </div>
                      <div className="mt-3 text-xs text-gray-500">
                        Workload: {judge.current_workload || 0}
                      </div>
                    </button>
                  )
                })
              )}
            </CardContent>
          </Card>

          <Card className="border-gray-200 shadow-sm">
            <CardHeader className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div>
                <CardTitle className="text-lg text-[#0e0f0c]">
                  {saveMode === 'create' ? 'Create Judge' : `Edit ${selectedJudgeId}`}
                </CardTitle>
                <p className="mt-2 text-sm text-gray-600">
                  Configure the judge profile, scoring behavior, comparison-track coverage, and authoring method.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={resetEditor} disabled={saving}>
                  Reset
                </Button>
                <Button onClick={handleSave} disabled={saving} className="bg-[#163300] text-white hover:bg-[#0e0f0c]">
                  {saving ? 'Saving...' : saveMode === 'create' ? 'Create Judge' : 'Save Changes'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-8">
              <section className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="judge-id">Judge ID</Label>
                    <Input
                      id="judge-id"
                      value={editor.judge_id}
                      onChange={(event) => updateEditor('judge_id', event.target.value)}
                      disabled={saveMode === 'edit'}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-name">Name</Label>
                    <Input
                      id="judge-name"
                      value={editor.name}
                      onChange={(event) => updateEditor('name', event.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="judge-title">Title</Label>
                    <Input
                      id="judge-title"
                      value={editor.title}
                      onChange={(event) => updateEditor('title', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-firm">Firm</Label>
                    <Input
                      id="judge-firm"
                      value={editor.firm}
                      onChange={(event) => updateEditor('firm', event.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="judge-expertise">Expertise</Label>
                    <Input
                      id="judge-expertise"
                      value={editor.expertise}
                      onChange={(event) => updateEditor('expertise', event.target.value)}
                      placeholder="Example: AI, fintech, healthcare"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-personality">Personality</Label>
                    <Input
                      id="judge-personality"
                      value={editor.personality}
                      onChange={(event) => updateEditor('personality', event.target.value)}
                      placeholder="Example: analytical, skeptical, founder-friendly"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="judge-investment-strategy">Investment Strategy</Label>
                  <Textarea
                    id="judge-investment-strategy"
                    value={editor.investment_strategy}
                    onChange={(event) => updateEditor('investment_strategy', event.target.value)}
                    rows={4}
                    placeholder="Describe how this judge typically evaluates opportunities."
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-4">
                  <div className="space-y-2">
                    <Label htmlFor="judge-years">Years in VC</Label>
                    <Input
                      id="judge-years"
                      value={editor.years_in_vc}
                      onChange={(event) => updateEditor('years_in_vc', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-age">Age</Label>
                    <Input
                      id="judge-age"
                      value={editor.age}
                      onChange={(event) => updateEditor('age', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-gender">Gender</Label>
                    <Input
                      id="judge-gender"
                      value={editor.gender}
                      onChange={(event) => updateEditor('gender', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="judge-education">Education</Label>
                    <Input
                      id="judge-education"
                      value={editor.education}
                      onChange={(event) => updateEditor('education', event.target.value)}
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-4 border-t border-gray-200 pt-8">
                <div>
                  <h2 className="text-base font-semibold text-[#0e0f0c]">Evaluation Behavior</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    These values shape the judge persona used in the evaluation prompt and comparison-group matching.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="strictness">Strictness (1-5)</Label>
                    <Input
                      id="strictness"
                      value={editor.strictness}
                      onChange={(event) => updateEditor('strictness', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="risk-tolerance">Risk Tolerance (1-5)</Label>
                    <Input
                      id="risk-tolerance"
                      value={editor.risk_tolerance}
                      onChange={(event) => updateEditor('risk_tolerance', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="experience-level">Experience Level (1-5)</Label>
                    <Input
                      id="experience-level"
                      value={editor.experience_level}
                      onChange={(event) => updateEditor('experience_level', event.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Comparison Tracks</Label>
                  <div className="flex flex-wrap gap-2">
                    {COMPARISON_TRACKS.map((track) => {
                      const selected = editor.comparison_tracks.includes(track)
                      return (
                        <Button
                          key={track}
                          type="button"
                          variant="outline"
                          onClick={() => toggleTrack(track)}
                          className={
                            selected
                              ? 'border-[#163300] bg-[#163300] text-white hover:bg-[#0e0f0c] hover:text-white'
                              : ''
                          }
                        >
                          {track}
                        </Button>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="industry-focus">Industry Focus</Label>
                  <Input
                    id="industry-focus"
                    value={editor.industry_focus}
                    onChange={(event) => updateEditor('industry_focus', event.target.value)}
                    placeholder="Comma-separated industries, for example AI, healthcare, enterprise"
                  />
                </div>
              </section>

              <section className="space-y-4 border-t border-gray-200 pt-8">
                <div>
                  <h2 className="text-base font-semibold text-[#0e0f0c]">Authoring Method</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Form mode relies on the profile fields above. Prompt mode adds a judge-specific raw instruction block before the global evaluation template.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(['form', 'prompt'] as JudgeAuthoringMode[]).map((mode) => {
                    const selected = editor.authoring_mode === mode
                    return (
                      <Button
                        key={mode}
                        type="button"
                        variant="outline"
                        onClick={() => updateEditor('authoring_mode', mode)}
                        className={
                          selected
                            ? 'border-[#163300] bg-[#163300] text-white hover:bg-[#0e0f0c] hover:text-white'
                            : ''
                        }
                      >
                        {mode === 'form' ? 'Form Mode' : 'Prompt Mode'}
                      </Button>
                    )
                  })}
                </div>

                {editor.authoring_mode === 'prompt' && (
                  <div className="space-y-2">
                    <Label htmlFor="prompt-override">Judge Prompt</Label>
                    <Textarea
                      id="prompt-override"
                      value={editor.prompt_override}
                      onChange={(event) => updateEditor('prompt_override', event.target.value)}
                      rows={10}
                      className="font-mono text-sm"
                      placeholder="Example: You are a skeptical enterprise investor. Challenge assumptions aggressively and demand evidence for customer demand, retention, and buying urgency."
                    />
                    <p className="text-xs text-gray-500">
                      This prompt is rendered with the same placeholders as the main evaluation template and is prepended to the final judge prompt.
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="form-notes">Internal Notes</Label>
                  <Textarea
                    id="form-notes"
                    value={editor.form_notes}
                    onChange={(event) => updateEditor('form_notes', event.target.value)}
                    rows={4}
                    placeholder="Optional admin notes about how this judge should be used."
                  />
                </div>
              </section>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
