'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import type { LLMProvider } from '@/lib/types'
import { LLM_CONFIGS, LLM_PROVIDER_ORDER } from '@/components/llm-provider-selector'
import {
  COMPARISON_TRACKS,
  getJudgeTrackCoverage,
  judgeMatchesComparisonTrack,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/comparison-track'

type UploadVersion = 'before' | 'after'
type UploadStatus = 'pending' | 'uploading' | 'success' | 'failed'

type UploadQueueItem = {
  id: string
  file: File
  teamNameGuess: string
  version: UploadVersion
  status: UploadStatus
  deckId?: string
  error?: string
}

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

function getFileFingerprint(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`
}

function sanitizeTeamName(raw: string): string {
  return raw
    .replace(/\.[^.]+$/, '')
    .replace(/[\-_]+(before|after)$/i, '')
    .replace(/[\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferVersionFromFilename(filename: string): UploadVersion {
  const base = filename.replace(/\.[^.]+$/, '')
  if (/(?:^|[\s_-])after$/i.test(base)) return 'after'
  return 'before'
}

function normalizeFiles(files: FileList | null): UploadQueueItem[] {
  if (!files) return []

  const picked = Array.from(files).filter(
    (file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  )

  return picked.map((file, index) => ({
    id: `${getFileFingerprint(file)}-${Date.now()}-${index}`,
    file,
    teamNameGuess: sanitizeTeamName(file.name),
    version: inferVersionFromFilename(file.name),
    status: 'pending',
  }))
}

export default function ComparisonGroupsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedTrack, setSelectedTrack] = useState<ComparisonTrack>('Others')
  const [selectedProvider, setSelectedProvider] = useState<LLMProvider>('openai-gpt4')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [groups, setGroups] = useState<GroupListItem[]>([])
  const [queue, setQueue] = useState<UploadQueueItem[]>([])

  const inputRef = useRef<HTMLInputElement>(null)

  const providerOptions = useMemo(
    () => LLM_PROVIDER_ORDER.filter((provider) => LLM_CONFIGS[provider]).map((provider) => ({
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
      setGroups(groupsPayload.data || [])
    } catch (error) {
      console.error(error)
      toast.error('Failed to load comparison groups')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authorized) return
    loadInitialData()
  }, [authorized])

  const judgeCoverage = useMemo(() => getJudgeTrackCoverage(judges), [judges])

  const eligibleJudges = useMemo(
    () => judges.filter((judge) => judgeMatchesComparisonTrack(judge, selectedTrack)),
    [judges, selectedTrack]
  )

  const eligibleJudgeIdSet = useMemo(
    () => new Set(eligibleJudges.map((judge) => judge.judge_id)),
    [eligibleJudges]
  )

  useEffect(() => {
    setSelectedJudgeIds((prev) => prev.filter((id) => eligibleJudgeIdSet.has(id)))
  }, [eligibleJudgeIdSet])

  const hasTrackCoverage = judgeCoverage[selectedTrack] >= 3

  const setQueueStatus = (id: string, patch: Partial<UploadQueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeFiles(files)
    if (normalized.length === 0) {
      toast('Please select at least one PDF file')
      return
    }

    const existing = new Set(queue.map((item) => getFileFingerprint(item.file)))
    const uniqueToAdd = normalized.filter((item) => !existing.has(getFileFingerprint(item.file)))

    if (uniqueToAdd.length === 0) {
      toast('These PDF file(s) are already in the queue')
      return
    }

    if (uniqueToAdd.length < normalized.length) {
      toast('Some duplicate PDF file(s) were skipped')
    }

    setQueue((prev) => [...prev, ...uniqueToAdd])
  }

  const clearQueue = () => {
    setQueue([])
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const removeFromQueue = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id))
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((prev) => {
      if (!eligibleJudgeIdSet.has(judgeId)) {
        toast.error(`Judge must match ${selectedTrack} track`)
        return prev
      }
      if (prev.includes(judgeId)) return prev.filter((id) => id !== judgeId)
      if (prev.length >= 3) return prev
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

  const handleCreateAndRun = async () => {
    if (!groupName.trim()) {
      toast.error('Group name is required')
      return
    }

    if (selectedJudgeIds.length !== 3) {
      toast.error('Please select exactly 3 judges')
      return
    }

    if (!hasTrackCoverage) {
      toast.error(`Not enough judges in ${selectedTrack} track (minimum 3 required)`)
      return
    }

    if (queue.length === 0) {
      toast.error('Please upload at least one PDF')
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
          judge_ids: selectedJudgeIds,
        }),
      })

      if (!createResponse.ok) {
        const payload = await createResponse.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to create comparison group')
      }

      const createPayload = await createResponse.json()
      const groupId = createPayload.group?.group_id as string

      if (!groupId) {
        throw new Error('Failed to create comparison group')
      }

      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]
        const resolvedTeamName = item.teamNameGuess

        if (!resolvedTeamName) {
          setQueueStatus(item.id, { status: 'failed', error: 'Missing team name from filename' })
          continue
        }

        setQueueStatus(item.id, { status: 'uploading', error: undefined })

        try {
          const cachedTeamId = teamCache.get(resolvedTeamName)
          const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
          teamCache.set(resolvedTeamName, teamId)

          const fileName = `comparison-groups/${groupId}/${teamId}-${item.version}-${Date.now()}-${index}.pdf`
          const { error: uploadError } = await supabase.storage
            .from('pitch-decks')
            .upload(fileName, item.file)

          if (uploadError) {
            throw new Error(uploadError.message || 'Storage upload failed')
          }

          const { data: urlData } = supabase.storage
            .from('pitch-decks')
            .getPublicUrl(fileName)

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
            })
            .select('deck_id')
            .single()

          if (deckError || !deck?.deck_id) {
            throw new Error(deckError?.message || 'Failed to create deck row')
          }

          authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
            method: 'POST',
          }).catch((error) => {
            console.error(`Background extraction failed for ${deck.deck_id}:`, error)
          })

          successCount += 1
          setQueueStatus(item.id, { status: 'success', deckId: deck.deck_id })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown upload error'
          setQueueStatus(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount === 0) {
        toast.error('No decks uploaded. Group was created but run did not start.')
        await loadInitialData()
        return
      }

      const runResponse = await authFetch(`/api/comparison-groups/${groupId}/run`, {
        method: 'POST',
      })

      if (!runResponse.ok) {
        const payload = await runResponse.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to start comparison run')
      }

      toast.success(`Comparison group started (${successCount} deck${successCount > 1 ? 's' : ''})`)

      setGroupName('')
      setSelectedTrack('Others')
      setSelectedJudgeIds([])
      setQueue([])
      if (inputRef.current) {
        inputRef.current.value = ''
      }

      await loadInitialData()
      router.push(`/admin/comparison-groups/${groupId}`)
    } catch (error) {
      console.error(error)
      const message = error instanceof Error ? error.message : 'Failed to create and run comparison group'
      toast.error(message)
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
      <div className="container mx-auto max-w-6xl py-8 space-y-6">
        <div>
          <h1 className="text-3xl font-bold" style={{ color: '#003135' }}>
            Comparison Groups
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Upload many decks, pick 3 judges and 1 model once, then run a single comparison batch.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create New Group</CardTitle>
            <CardDescription>
              Group-level setup for bulk AI evaluation and ranking.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="groupName">Group Name</Label>
              <Input
                id="groupName"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Example: March Batch - Top 20"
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
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {COMPARISON_TRACKS.map((track) => {
                  const count = judgeCoverage[track]
                  const meetsMin = count >= 3
                  return (
                    <div
                      key={track}
                      className={`rounded-md border px-3 py-2 text-xs ${
                        meetsMin ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {track}: {count} judge{count === 1 ? '' : 's'} {meetsMin ? '(OK)' : '(Need 3+)'}
                    </div>
                  )
                })}
              </div>
            </div>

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
              <Label>Pick 3 Judges for {selectedTrack} ({selectedJudgeIds.length}/3)</Label>
              {!hasTrackCoverage && (
                <p className="text-xs text-red-600">
                  {selectedTrack} track currently has fewer than 3 judges. Update judge track tags first.
                </p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {eligibleJudges.map((judge) => {
                  const selected = selectedJudgeIds.includes(judge.judge_id)
                  return (
                    <button
                      key={judge.judge_id}
                      type="button"
                      className={`border rounded-md px-3 py-2 text-left transition-colors ${
                        selected
                          ? 'border-[#024950] bg-[#EAF4F5]'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                      onClick={() => toggleJudge(judge.judge_id)}
                    >
                      <div className="font-medium text-sm">{judge.name}</div>
                      <div className="text-xs text-gray-500">
                        {judge.judge_id} • workload {judge.current_workload || 0}
                      </div>
                      <div className="text-xs text-gray-500">
                        {judge.title || 'Judge'}{judge.firm ? ` • ${judge.firm}` : ''}
                      </div>
                      <div className="text-xs text-gray-500">
                        {judge.expertise || 'General expertise'} • {judge.years_in_vc || 0} years VC
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(judge.comparison_tracks || []).map((track) => (
                          <Badge key={`${judge.judge_id}-${track}`} variant="outline" className="text-[10px] px-1.5 py-0.5">
                            {track}
                          </Badge>
                        ))}
                      </div>
                    </button>
                  )
                })}
              </div>
              {eligibleJudges.length === 0 && (
                <p className="text-xs text-gray-500">No judges currently tagged for this track.</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Deck PDFs</Label>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(event) => handleFiles(event.target.files)}
              />

              <div className="border rounded-md p-4 bg-white flex items-center justify-between">
                <span className="text-sm text-gray-600 truncate max-w-[75%]">
                  {queue.length > 0
                    ? `${queue.length} file(s) selected`
                    : 'No files selected'}
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                    Add PDFs
                  </Button>
                  {queue.length > 0 && (
                    <Button type="button" variant="outline" onClick={clearQueue}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              {queue.length > 0 && (
                <div className="max-h-64 overflow-auto border rounded-md bg-white divide-y">
                  {queue.map((item) => (
                    <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.file.name}</p>
                        <p className="text-xs text-gray-500">
                          Team: {item.teamNameGuess || 'Unknown'} • Version: {item.version}
                        </p>
                        {item.error && <p className="text-xs text-red-600">{item.error}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={item.status === 'failed' ? 'destructive' : item.status === 'success' ? 'default' : 'outline'}>
                          {item.status}
                        </Badge>
                        {!creating && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removeFromQueue(item.id)}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Button
              onClick={handleCreateAndRun}
              disabled={creating || selectedJudgeIds.length !== 3 || queue.length === 0 || !groupName.trim() || !hasTrackCoverage}
              className="text-white"
              style={{ backgroundColor: '#024950' }}
            >
              {creating ? 'Creating Group & Running...' : 'Create Group and Start Run'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Groups</CardTitle>
            <CardDescription>Open any group to track rankings, status, and exports.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {groups.length === 0 && (
              <div className="text-sm text-gray-600">No comparison groups created yet.</div>
            )}

            {groups.map((group) => (
              <div key={group.group_id} className="border rounded-md px-3 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{group.name}</p>
                  <p className="text-xs text-gray-500">
                    {new Date(group.created_at).toLocaleString()} • Track: {group.track} • Model: {group.llm_provider}
                  </p>
                  <p className="text-xs text-gray-500">
                    Decks: {group.totals?.total_decks || 0} • Evaluations: {group.totals?.total_evaluations || 0}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant={group.status === 'failed' ? 'destructive' : group.status === 'completed' ? 'default' : 'secondary'}>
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
