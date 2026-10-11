'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import type { ComparisonTrack } from '@/lib/workspace/comparison-track'
import { sortJudgesById } from '@/lib/evaluation/judge-utils'
import type { Judge } from '@/lib/types'
import type { JudgeEditorState, JudgeSaveMode as SaveMode } from '@/lib/evaluation/judge-editor-contracts'
import { buildEditorState, getAuthoringMode, getNextJudgeId, clampOneToFive, parseIndustryFocus, parseOptionalNumber } from '@/lib/evaluation/judge-editor-draft'
import { JudgeLibraryScreen } from '@/components/admin/judges/judge-library-screen'
import { JudgeEditorDialog } from '@/components/admin/judges/judge-editor-dialog'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'

export default function JudgesAdminPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [judges, setJudges] = useState<Judge[]>([])
  const [readState, setReadState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const readGeneration = useRef(0)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedJudgeId, setSelectedJudgeId] = useState<string | null>(null)
  const [saveMode, setSaveMode] = useState<SaveMode>('edit')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editor, setEditor] = useState<JudgeEditorState>(() =>
    buildEditorState(undefined, 'J1')
  )

  const selectedId = useRef(selectedJudgeId)
  selectedId.current = selectedJudgeId
  const openEditor = useRef(editorOpen)
  openEditor.current = editorOpen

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
    const generation = ++readGeneration.current
    const current = () => generation === readGeneration.current
    setReadState('loading')
    try {
      const { data, error } = await supabase
        .from('judges')
        .select('*')
        .order('judge_id')

      if (error) {
        throw error
      }

      const rows = data ?? []
      if (!Array.isArray(rows) || rows.some(judge => !judge || typeof judge.judge_id !== 'string' || typeof judge.name !== 'string' ||
        ['role_label', 'title', 'firm', 'expertise', 'personality', 'investment_strategy'].some(key => judge[key] != null && typeof judge[key] !== 'string') ||
        (judge.current_workload != null && typeof judge.current_workload !== 'number') ||
        (judge.comparison_tracks != null && (!Array.isArray(judge.comparison_tracks) || judge.comparison_tracks.some((track: unknown) => typeof track !== 'string')))))
        throw new Error('Invalid judge library response')
      if (!current()) return
      const sortedJudges = sortJudgesById(rows as Judge[])
      setJudges(sortedJudges)
      setReadState('ready')
      // Read-only recovery must not replace an already-open editor draft.
      // An explicit post-save ID still rehydrates its persisted record.
      if (preferredJudgeId === undefined && openEditor.current) return

      const resolvedJudgeId =
        preferredJudgeId === undefined
          ? selectedId.current || sortedJudges[0]?.judge_id || null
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
      if (!current()) return
      setReadState('unavailable')
      console.error('Error fetching judges:', error)
      toast.error('Failed to load judges')
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    void loadJudges()
    const reads = readGeneration
    return () => { reads.current++ }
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

  return <JudgeLibraryScreen judges={judges} filteredJudges={filteredJudges} selectedJudge={selectedJudge}
    selectedJudgeId={selectedJudgeId} stats={stats} search={searchTerm} readState={readState}
    onSearchChange={setSearchTerm} onSelectJudge={selectJudge} onCreateJudge={startCreateJudge}
    onEditJudge={openEditorForJudge} onRetry={() => void loadJudges()}
    editorDialog={editorOpen ? <JudgeEditorDialog editor={editor} saveMode={saveMode} selectedJudgeId={selectedJudgeId}
      saving={saving} readReady={readState === 'ready' && (saveMode === 'create' || !!selectedJudge)} onUpdate={updateEditor} onToggleTrack={toggleTrack}
      onReset={resetEditor} onSave={handleSave} onClose={() => setEditorOpen(false)} /> : undefined} />
}
