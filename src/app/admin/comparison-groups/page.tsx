'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import type {
  DeckContentType,
  JudgeAssignmentMode,
  LLMProvider,
} from '@/lib/types'
import { detectVideoProvider } from '@/lib/video-utils'
import { LLM_CONFIGS, LLM_PROVIDER_ORDER } from '@/lib/llm-providers'
import { normalizeComparisonGroupJudgeAssignmentMode } from '@/lib/comparison-groups'
import {
  COMPARISON_TRACKS,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/comparison-track'
import {
  getQueueDuplicateKey,
  normalizeSubmissionFiles,
  parseVideoLinkQueue,
  type SubmissionQueueItem,
  type UploadVersion,
} from '@/lib/comparison-group-submissions'

type JudgeOption = {
  judge_id: string
  name: string
  current_workload: number
  title?: string | null
  firm?: string | null
  expertise?: string | null
  years_in_vc?: number | null
  comparison_tracks?: ComparisonTrack[]
  traits?: unknown
}

type GroupListItem = {
  group_id: string
  name: string
  track: ComparisonTrack
  judge_assignment_mode: JudgeAssignmentMode
  status: 'draft' | 'running' | 'completed' | 'failed'
  llm_provider: string
  created_at: string
  totals?: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

function isQueueItemPending(item: SubmissionQueueItem) {
  return item.status === 'pending' || item.status === 'failed'
}

function hasResolvedTeamName(item: SubmissionQueueItem, defaultTeamName: string) {
  return Boolean(item.teamName.trim() || defaultTeamName.trim())
}

function formatContentTypeLabel(contentType: DeckContentType) {
  return contentType === 'video' ? 'Video' : 'PDF'
}

function buildStoragePath(groupId: string, teamId: string, item: SubmissionQueueItem, index: number) {
  const folder = item.contentType === 'video' ? 'videos' : 'pdfs'
  const extension =
    item.originalFilename?.split('.').pop()?.toLowerCase() ||
    (item.contentType === 'video' ? 'mp4' : 'pdf')

  return `comparison-groups/${groupId}/${folder}/${teamId}-${item.version}-${Date.now()}-${index}.${extension}`
}

export default function ComparisonGroupsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)

  const [groupName, setGroupName] = useState('')
  const [selectedTrack, setSelectedTrack] = useState<ComparisonTrack>('Others')
  const [selectedProvider, setSelectedProvider] = useState<LLMProvider>('openai-gpt4')
  const [judgeAssignmentMode, setJudgeAssignmentMode] = useState<JudgeAssignmentMode>('fixed')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])

  const [defaultTeamName, setDefaultTeamName] = useState('')
  const [defaultVersion, setDefaultVersion] = useState<UploadVersion>('before')
  const [linkInput, setLinkInput] = useState('')
  const [queue, setQueue] = useState<SubmissionQueueItem[]>([])

  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [groups, setGroups] = useState<GroupListItem[]>([])

  const fileInputRef = useRef<HTMLInputElement>(null)

  const providerOptions = useMemo(
    () =>
      LLM_PROVIDER_ORDER.filter((provider) => LLM_CONFIGS[provider]).map((provider) => ({
        value: provider,
        label: LLM_CONFIGS[provider].model,
      })),
    []
  )

  const loadInitialData = async () => {
    setLoading(true)
    try {
      const [judgesResponse, groupsResponse] = await Promise.all([
        supabase
          .from('judges')
          .select('judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits')
          .order('current_workload', { ascending: true })
          .order('judge_id', { ascending: true }),
        authFetch('/api/comparison-groups'),
      ])

      if (judgesResponse.error) {
        throw new Error('Failed to fetch judges')
      }

      const resolvedJudges = ((judgesResponse.data || []) as JudgeOption[]).map((judge) => ({
        ...judge,
        comparison_tracks: resolveJudgeComparisonTracks(judge),
      }))
      setJudges(resolvedJudges)

      if (!groupsResponse.ok) {
        throw new Error('Failed to fetch groups')
      }

      const groupsPayload = await groupsResponse.json()
      setGroups(
        ((groupsPayload.data || []) as GroupListItem[]).map((group) => ({
          ...group,
          judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(group.judge_assignment_mode),
        }))
      )
    } catch (error) {
      console.error(error)
      toast.error('Failed to load comparison groups')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authorized) return
    void loadInitialData()
  }, [authorized])

  const queueSummary = useMemo(() => {
    const pdfCount = queue.filter((item) => item.contentType === 'pdf').length
    const videoCount = queue.filter((item) => item.contentType === 'video').length
    const readyCount = queue.filter(
      (item) => item.status !== 'failed' && hasResolvedTeamName(item, defaultTeamName)
    ).length
    const needsTeamCount = queue.filter(
      (item) => item.status !== 'failed' && !hasResolvedTeamName(item, defaultTeamName)
    ).length

    return {
      total: queue.length,
      pdfCount,
      videoCount,
      readyCount,
      needsTeamCount,
    }
  }, [queue, defaultTeamName])

  const appendQueueItems = (items: SubmissionQueueItem[]) => {
    if (items.length === 0) return

    const existing = new Set(queue.map(getQueueDuplicateKey))
    const uniqueItems = items.filter((item) => !existing.has(getQueueDuplicateKey(item)))

    if (uniqueItems.length === 0) {
      toast.error('These submissions are already in the queue')
      return
    }

    if (uniqueItems.length < items.length) {
      toast('Some duplicate submissions were skipped')
    }

    setQueue((prev) => [...prev, ...uniqueItems])
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeSubmissionFiles(files)
    if (normalized.length === 0) {
      toast.error('Select PDF or video files')
      return
    }

    appendQueueItems(
      normalized.map((item) => ({
        ...item,
        teamName: item.teamName || defaultTeamName.trim(),
        version: item.version || defaultVersion,
      }))
    )
  }

  const handleAddLinks = () => {
    const normalized = parseVideoLinkQueue(linkInput, {
      teamName: defaultTeamName.trim(),
      version: defaultVersion,
    })

    if (normalized.length === 0) {
      toast.error('Paste at least one video link')
      return
    }

    appendQueueItems(normalized)
    setLinkInput('')
  }

  const updateQueueItem = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item
      )
    )
  }

  const removeQueueItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((prev) => {
      if (prev.includes(judgeId)) {
        return prev.filter((id) => id !== judgeId)
      }

      return [...prev, judgeId]
    })
  }

  const createOrGetTeamId = async (resolvedTeamName: string): Promise<string> => {
    const { data: existingTeam, error: existingError } = await supabase
      .from('teams')
      .select('team_id')
      .eq('team_name', resolvedTeamName)
      .single()

    if (existingTeam?.team_id) {
      return existingTeam.team_id
    }

    if (existingError && existingError.code !== 'PGRST116') {
      throw new Error(`Failed to lookup team: ${resolvedTeamName}`)
    }

    const { data: newTeam, error: teamError } = await supabase
      .from('teams')
      .insert({ team_name: resolvedTeamName })
      .select('team_id')
      .single()

    if (teamError || !newTeam?.team_id) {
      throw new Error(`Failed to create team: ${resolvedTeamName}`)
    }

    return newTeam.team_id
  }

  const createSubmissionForQueueItem = async (
    item: SubmissionQueueItem,
    index: number,
    groupId: string,
    teamCache: Map<string, string>
  ) => {
    const resolvedTeamName = item.teamName.trim() || defaultTeamName.trim()

    if (!resolvedTeamName) {
      throw new Error('Team name is required')
    }

    const cachedTeamId = teamCache.get(resolvedTeamName)
    const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
    teamCache.set(resolvedTeamName, teamId)

    if (item.sourceKind === 'file' && item.file) {
      const storagePath = buildStoragePath(groupId, teamId, item, index)
      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(storagePath, item.file)

      if (uploadError) {
        throw new Error(uploadError.message || 'Storage upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(storagePath)

      const { data: deck, error: deckError } = await supabase
        .from('decks')
        .insert({
          team_id: teamId,
          version: item.version,
          file_url: urlData.publicUrl,
          status: 'uploaded',
          requested_evaluation_mode: 'ai',
          comparison_group_id: groupId,
          enable_visual_analysis: false,
          content_type: item.contentType,
          source_type: 'upload',
        })
        .select('deck_id')
        .single()

      if (deckError || !deck?.deck_id) {
        throw new Error(deckError?.message || 'Failed to create submission row')
      }

      if (item.contentType === 'video') {
        const { error: videoAssetError } = await supabase
          .from('video_assets')
          .insert({
            deck_id: deck.deck_id,
            source_type: 'upload',
            source_url: urlData.publicUrl,
            normalized_source_url: urlData.publicUrl,
            storage_bucket: 'pitch-decks',
            storage_path: storagePath,
            original_filename: item.originalFilename || item.file.name,
            mime_type: item.mimeType || item.file.type || 'video/mp4',
            size_bytes: item.file.size,
            provider: 'direct',
          })

        if (videoAssetError) {
          throw new Error(videoAssetError.message || 'Failed to save video metadata')
        }

        authFetch(`/api/decks/${deck.deck_id}/analyze-video`, {
          method: 'POST',
        }).catch((error) => {
          console.error(`Background video analysis failed for ${deck.deck_id}:`, error)
        })
      } else {
        authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
          method: 'POST',
        }).catch((error) => {
          console.error(`Background extraction failed for ${deck.deck_id}:`, error)
        })
      }

      return deck.deck_id
    }

    if (!item.normalizedUrl || !item.url) {
      throw new Error('Video link is invalid')
    }

    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .insert({
        team_id: teamId,
        version: item.version,
        file_url: item.normalizedUrl,
        status: 'uploaded',
        requested_evaluation_mode: 'ai',
        comparison_group_id: groupId,
        enable_visual_analysis: false,
        content_type: 'video',
        source_type: 'external_url',
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      throw new Error(deckError?.message || 'Failed to create submission row')
    }

    const { error: videoAssetError } = await supabase
      .from('video_assets')
      .insert({
        deck_id: deck.deck_id,
        source_type: 'external_url',
        source_url: item.url,
        normalized_source_url: item.normalizedUrl,
        original_filename: item.sourceLabel,
        provider: detectVideoProvider(item.normalizedUrl),
      })

    if (videoAssetError) {
      throw new Error(videoAssetError.message || 'Failed to save video metadata')
    }

    authFetch(`/api/decks/${deck.deck_id}/analyze-video`, {
      method: 'POST',
    }).catch((error) => {
      console.error(`Background video analysis failed for ${deck.deck_id}:`, error)
    })

    return deck.deck_id
  }

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      toast.error('Group name is required')
      return
    }

    if (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0) {
      toast.error('Select at least 1 judge for a fixed panel')
      return
    }

    if (queue.length === 0) {
      toast.error('Add at least one submission')
      return
    }

    if (queueSummary.readyCount === 0) {
      toast.error('Add at least one valid submission before creating the group')
      return
    }

    setCreating(true)

    try {
      const createResponse = await authFetch('/api/comparison-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: groupName.trim(),
          track: selectedTrack,
          llm_provider: selectedProvider,
          judge_assignment_mode: judgeAssignmentMode,
          ...(judgeAssignmentMode === 'fixed' ? { judge_ids: selectedJudgeIds } : {}),
        }),
      })

      if (!createResponse.ok) {
        const payload = await createResponse.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to create comparison group')
      }

      const createPayload = await createResponse.json()
      const groupId = createPayload.group?.group_id as string

      if (!groupId) {
        throw new Error('Comparison group creation did not return an id')
      }

      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]

        if (!isQueueItemPending(item)) {
          continue
        }

        updateQueueItem(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await createSubmissionForQueueItem(item, index, groupId, teamCache)
          successCount += 1
          updateQueueItem(item.id, { status: item.contentType === 'video' ? 'processing' : 'success', deckId })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to create submission'
          updateQueueItem(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount === 0) {
        toast.error('Group created, but no submissions were added')
        await loadInitialData()
        router.push(`/admin/comparison-groups/${groupId}`)
        return
      }

      toast.success(`Group created with ${successCount} submission${successCount === 1 ? '' : 's'}`)

      setGroupName('')
      setSelectedTrack('Others')
      setSelectedProvider('openai-gpt4')
      setJudgeAssignmentMode('fixed')
      setSelectedJudgeIds([])
      setDefaultTeamName('')
      setDefaultVersion('before')
      setLinkInput('')
      setQueue([])
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }

      await loadInitialData()
      router.push(`/admin/comparison-groups/${groupId}`)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to create comparison group')
    } finally {
      setCreating(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading comparison groups...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-6xl space-y-6 py-8">
        <div>
          <h1 className="text-3xl font-bold text-[#003135]">Comparison Groups</h1>
          <p className="mt-1 text-sm text-gray-600">
            Configure a batch, add PDF and video submissions, then manage readiness and evaluation from the group detail page.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create Comparison Group</CardTitle>
            <CardDescription>
              One place to set the panel, add submissions, and hand the batch off to the detail workflow.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            <section className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="groupName">Group Name</Label>
                  <Input
                    id="groupName"
                    value={groupName}
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="Example: April video pitch experiment"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Track</Label>
                  <Select
                    value={selectedTrack}
                    onValueChange={(value) => setSelectedTrack(value as ComparisonTrack)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select track" />
                    </SelectTrigger>
                    <SelectContent>
                      {COMPARISON_TRACKS.map((track) => (
                        <SelectItem key={track} value={track}>
                          {track}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Model</Label>
                  <Select
                    value={selectedProvider}
                    onValueChange={(value) => setSelectedProvider(value as LLMProvider)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select model" />
                    </SelectTrigger>
                    <SelectContent>
                      {providerOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Judge Assignment</Label>
                  <div className="flex flex-wrap gap-2">
                    {(['fixed', 'flexible', 'all'] as JudgeAssignmentMode[]).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setJudgeAssignmentMode(mode)
                          if (mode !== 'fixed') setSelectedJudgeIds([])
                        }}
                        className={
                          judgeAssignmentMode === mode
                            ? 'border-[#024950] bg-[#024950] text-white hover:bg-[#01373d] hover:text-white'
                            : ''
                        }
                      >
                        {mode === 'fixed' ? 'Fixed panel' : mode === 'all' ? 'All judges' : 'Flexible'}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              {judgeAssignmentMode === 'fixed' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Select Judges ({selectedJudgeIds.length} selected)</Label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedJudgeIds(judges.map((j) => j.judge_id))}
                        className="text-xs h-7"
                      >
                        Select all
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedJudgeIds([])}
                        className="text-xs h-7"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3 max-h-[420px] overflow-y-auto pr-1">
                    {judges.map((judge) => {
                      const selected = selectedJudgeIds.includes(judge.judge_id)
                      return (
                        <button
                          key={judge.judge_id}
                          type="button"
                          onClick={() => toggleJudge(judge.judge_id)}
                          className={`rounded-md border px-3 py-3 text-left transition-colors ${
                            selected
                              ? 'border-[#024950] bg-[#EAF4F5]'
                              : 'border-gray-200 bg-white hover:border-gray-300'
                          }`}
                        >
                          <div className="font-medium text-sm text-[#003135]">{judge.name}</div>
                          <div className="mt-1 text-xs text-gray-500">
                            workload {judge.current_workload || 0}
                            {judge.comparison_tracks && judge.comparison_tracks.length > 0
                              ? ` • ${judge.comparison_tracks.join(', ')}`
                              : ''}
                          </div>
                          <div className="mt-0.5 text-xs text-gray-500">
                            {judge.title || 'Judge'}{judge.firm ? ` • ${judge.firm}` : ''}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  {judges.length === 0 && (
                    <p className="text-xs text-gray-500">No judges found.</p>
                  )}
                </div>
              ) : judgeAssignmentMode === 'all' ? (
                <div className="rounded-md border border-[#024950] bg-[#EAF4F5] px-4 py-3 text-sm text-[#003135]">
                  <span className="font-semibold">All {judges.length} judges</span> will evaluate every submission in this group. Use this for calibration runs.
                </div>
              ) : (
                <div className="rounded-md border border-[#AFDDE5] bg-[#F7FBFC] px-4 py-3 text-sm text-gray-600">
                  Judges will be auto-assigned per deck within the selected track.
                </div>
              )}
            </section>

            <section className="space-y-4 border-t border-gray-200 pt-8">
              <div>
                <h2 className="text-lg font-semibold text-[#003135]">Add Submissions</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Add files or paste links. Team names and versions stay editable in the queue below.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf,video/*,.mp4,.mov,.webm,.m4v"
                multiple
                className="hidden"
                onChange={(event) => handleFiles(event.target.files)}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  Choose Files
                </Button>
                <span className="text-sm text-gray-600">PDFs and video files are both supported.</span>
                {queue.length > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={clearQueue}>
                    Clear Queue
                  </Button>
                )}
              </div>

              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_240px]">
                <div className="space-y-2">
                  <Label htmlFor="comparison-group-links">Paste Video Links</Label>
                  <Textarea
                    id="comparison-group-links"
                    value={linkInput}
                    onChange={(event) => setLinkInput(event.target.value)}
                    rows={4}
                    placeholder={'https://www.youtube.com/watch?v=...\nhttps://example.com/demo.mp4'}
                  />
                  <p className="text-xs text-gray-500">
                    Paste one link per line. Edit team names in the queue below.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="default-team">Default Team Name (Optional)</Label>
                    <Input
                      id="default-team"
                      value={defaultTeamName}
                      onChange={(event) => setDefaultTeamName(event.target.value)}
                      placeholder="Used when a row has no team name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Default Version</Label>
                    <Select
                      value={defaultVersion}
                      onValueChange={(value) => setDefaultVersion(value as UploadVersion)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select version" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="before">Before</SelectItem>
                        <SelectItem value="after">After</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="button" variant="outline" onClick={handleAddLinks} className="w-full">
                    Add Links
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                <span>{queueSummary.total} queued</span>
                <span>{queueSummary.pdfCount} PDF</span>
                <span>{queueSummary.videoCount} video</span>
                <span>{queueSummary.readyCount} ready</span>
                {queueSummary.needsTeamCount > 0 && <span>{queueSummary.needsTeamCount} need team names</span>}
              </div>

              {queue.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                  <div className="grid grid-cols-[100px_minmax(0,1fr)_minmax(180px,220px)_120px_110px_90px] gap-3 border-b bg-gray-50 px-4 py-3 text-xs font-medium uppercase tracking-wide text-gray-500">
                    <div>Type</div>
                    <div>Source</div>
                    <div>Team</div>
                    <div>Version</div>
                    <div>Status</div>
                    <div />
                  </div>
                  <div className="max-h-[420px] overflow-y-auto divide-y">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-[100px_minmax(0,1fr)_minmax(180px,220px)_120px_110px_90px] items-center gap-3 px-4 py-3"
                      >
                        <div>
                          <Badge variant="outline">{formatContentTypeLabel(item.contentType)}</Badge>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-[#003135]">
                            {item.sourceLabel}
                          </div>
                          {item.error && (
                            <div className="mt-1 text-xs text-red-600">{item.error}</div>
                          )}
                        </div>
                        <Input
                          value={item.teamName}
                          className={!hasResolvedTeamName(item, defaultTeamName) ? 'border-red-300 focus-visible:ring-red-200' : undefined}
                          onChange={(event) =>
                            updateQueueItem(item.id, { teamName: event.target.value, status: 'pending', error: undefined })
                          }
                          placeholder="Team name"
                        />
                        <Select
                          value={item.version}
                          onValueChange={(value) =>
                            updateQueueItem(item.id, { version: value as UploadVersion, status: 'pending' })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Version" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="before">Before</SelectItem>
                            <SelectItem value="after">After</SelectItem>
                          </SelectContent>
                        </Select>
                      <div>
                        <Badge
                          variant={
                              !hasResolvedTeamName(item, defaultTeamName)
                                ? 'secondary'
                                : item.status === 'failed'
                                  ? 'destructive'
                                  : item.status === 'success'
                                    ? 'default'
                                    : 'outline'
                          }
                        >
                            {!hasResolvedTeamName(item, defaultTeamName) ? 'needs team' : item.status}
                        </Badge>
                      </div>
                        <div className="text-right">
                          <Button type="button" variant="outline" size="sm" onClick={() => removeQueueItem(item.id)}>
                            Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <div className="border-t border-gray-200 pt-6">
              <Button
                onClick={handleCreateGroup}
                disabled={
                  creating ||
                  !groupName.trim() ||
                  queue.length === 0 ||
                  queueSummary.readyCount === 0 ||
                  (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0)
                }
                className="bg-[#024950] text-white hover:bg-[#01373d]"
              >
                {creating ? 'Creating Group...' : 'Create Group'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Groups</CardTitle>
            <CardDescription>Open any group to review readiness, run evaluations, and inspect results.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {groups.length === 0 && <div className="text-sm text-gray-600">No comparison groups created yet.</div>}

            {groups.map((group) => (
              <div
                key={group.group_id}
                className="flex items-center justify-between gap-3 rounded-md border px-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{group.name}</p>
                  <p className="text-xs text-gray-500">
                    {new Date(group.created_at).toLocaleString()} • Track: {group.track} • Model: {group.llm_provider}
                  </p>
                  <p className="text-xs text-gray-500">
                    Mode: {group.judge_assignment_mode === 'fixed' ? 'Fixed panel' : 'Flexible assignment'} • Submissions: {group.totals?.total_decks || 0}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      group.status === 'failed'
                        ? 'destructive'
                        : group.status === 'completed'
                          ? 'default'
                          : 'secondary'
                    }
                  >
                    {group.status}
                  </Badge>
                  <Link href={`/admin/comparison-groups/${group.group_id}`}>
                    <Button variant="outline" className="border-[#024950] text-[#024950]">
                      Open
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
