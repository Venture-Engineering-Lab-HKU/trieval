'use client'

import { useCallback, useEffect, useMemo, useRef, useState, use } from 'react'
import Link from 'next/link'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts'
import {
  Activity,
  BarChart3,
  FileDown,
  Gauge,
  PlayCircle,
  RefreshCw,
  Upload,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import {
  judgeMatchesComparisonTrack,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/comparison-track'

type GroupDetailsPayload = {
  group: {
    group_id: string
    name: string
    track: ComparisonTrack
    status: 'draft' | 'running' | 'completed' | 'failed'
    llm_provider: string
    created_at: string
    started_at?: string | null
    completed_at?: string | null
  }
  judges: Array<{
    judge_id: string
    panel_name: string
    position: number
    name: string
    current_workload: number
    title: string
    firm: string
    expertise: string
    years_in_vc: number
    comparison_tracks: ComparisonTrack[]
  }>
  decks: Array<{
    deck_id: string
    team_name: string
    version: string
    status: string
    file_url?: string | null
    evaluations_count: number
    average_score: number | null
    pass_votes: number
    fail_votes: number
    pass_rate: string
    rank: number | null
    created_at: string
  }>
  totals: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

type RunMode = 'pending' | 'failed' | 'all'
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

const COLORS = {
  dark: '#003135',
  primary: '#024950',
  accent: '#0FA4AF',
  soft: '#AFDDE5',
}

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  draft: { bg: 'rgba(175,221,229,0.45)', text: COLORS.dark, border: 'rgba(2,73,80,0.25)' },
  running: { bg: 'rgba(15,164,175,0.2)', text: COLORS.primary, border: 'rgba(2,73,80,0.35)' },
  completed: { bg: 'rgba(15,164,175,0.24)', text: COLORS.dark, border: 'rgba(2,73,80,0.35)' },
  failed: { bg: 'rgba(2,73,80,0.16)', text: COLORS.dark, border: 'rgba(2,73,80,0.35)' },
  uploaded: { bg: 'rgba(175,221,229,0.35)', text: COLORS.dark, border: 'rgba(2,73,80,0.2)' },
  assigned: { bg: 'rgba(15,164,175,0.15)', text: COLORS.primary, border: 'rgba(2,73,80,0.2)' },
  evaluating: { bg: 'rgba(2,73,80,0.2)', text: COLORS.dark, border: 'rgba(2,73,80,0.35)' },
}

function compactLabel(value: string, max = 26): string {
  if (!value) return 'Unknown Team'
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}…`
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

function StatusPill({ status }: { status: string }) {
  const tone = STATUS_COLORS[status] || STATUS_COLORS.draft

  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
      style={{
        backgroundColor: tone.bg,
        color: tone.text,
        borderColor: tone.border,
      }}
    >
      {status}
    </span>
  )
}

export default function ComparisonGroupDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['admin'])

  const [loading, setLoading] = useState(true)
  const [runningMode, setRunningMode] = useState<RunMode | null>(null)
  const [exportingType, setExportingType] = useState<'summary' | 'detailed' | null>(null)
  const [payload, setPayload] = useState<GroupDetailsPayload | null>(null)

  const [availableJudges, setAvailableJudges] = useState<JudgeOption[]>([])
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])

  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([])
  const [uploadingDecks, setUploadingDecks] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const initializedJudgeGroupIdRef = useRef<string | null>(null)

  const loadGroup = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoading(true)
    }

    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}`)
      if (!response.ok) {
        throw new Error('Failed to load comparison group')
      }
      const data = await response.json()
      setPayload(data as GroupDetailsPayload)
    } catch (error) {
      console.error(error)
      toast.error('Failed to load comparison group')
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.id])

  const loadJudges = useCallback(async () => {
    const { data, error } = await supabase
      .from('judges')
      .select('judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits')
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true })

    if (error) {
      console.error(error)
      toast.error('Failed to load judges')
      return
    }

    const resolved = ((data || []) as JudgeOption[]).map((judge) => ({
      ...judge,
      comparison_tracks: resolveJudgeComparisonTracks(judge),
    }))
    setAvailableJudges(resolved)
  }, [])

  useEffect(() => {
    if (!authorized) return
    loadGroup(true)
    loadJudges()
  }, [authorized, loadGroup, loadJudges])

  useEffect(() => {
    if (!authorized) return
    if (!payload) return
    if (payload.group.status !== 'running') return

    const interval = setInterval(() => {
      loadGroup(false)
    }, 3000)

    return () => clearInterval(interval)
  }, [authorized, payload, loadGroup])

  useEffect(() => {
    if (!payload) return
    if (initializedJudgeGroupIdRef.current === payload.group.group_id) return
    setSelectedJudgeIds(payload.judges.map((judge) => judge.judge_id))
    initializedJudgeGroupIdRef.current = payload.group.group_id
  }, [payload])

  const trackMatchedJudges = useMemo(() => {
    if (!payload) return [] as JudgeOption[]
    return availableJudges.filter((judge) => judgeMatchesComparisonTrack(judge, payload.group.track))
  }, [availableJudges, payload])

  const trackMatchedJudgeIdSet = useMemo(
    () => new Set(trackMatchedJudges.map((judge) => judge.judge_id)),
    [trackMatchedJudges]
  )

  useEffect(() => {
    setSelectedJudgeIds((prev) => prev.filter((judgeId) => trackMatchedJudgeIdSet.has(judgeId)))
  }, [trackMatchedJudgeIdSet])

  const derived = useMemo(() => {
    if (!payload) {
      return {
        avgScore: 0,
        completedRate: 0,
        passVoteRate: 0,
        totalVotes: 0,
        topDecks: [] as GroupDetailsPayload['decks'],
        scoreBarData: [] as Array<{ name: string; fullName: string; score: number }>,
        voteBarData: [] as Array<{ name: string; fullName: string; passVotes: number; failVotes: number }>,
        statusPieData: [] as Array<{ name: string; value: number; color: string }>,
        spreadAreaData: [] as Array<{ bucket: string; decks: number }>,
      }
    }

    const scoredDecks = payload.decks.filter((deck) => deck.average_score !== null)
    const scoreTotal = scoredDecks.reduce((sum, deck) => sum + (deck.average_score || 0), 0)
    const avgScore = scoredDecks.length > 0 ? Number((scoreTotal / scoredDecks.length).toFixed(2)) : 0

    const completedRate = payload.totals.total_decks > 0
      ? Number(((payload.totals.completed / payload.totals.total_decks) * 100).toFixed(1))
      : 0

    const totalPassVotes = payload.decks.reduce((sum, deck) => sum + deck.pass_votes, 0)
    const totalFailVotes = payload.decks.reduce((sum, deck) => sum + deck.fail_votes, 0)
    const totalVotes = totalPassVotes + totalFailVotes
    const passVoteRate = totalVotes > 0 ? Number(((totalPassVotes / totalVotes) * 100).toFixed(1)) : 0

    const topDecks = [...payload.decks]
      .filter((deck) => deck.rank !== null)
      .sort((a, b) => (a.rank || 999) - (b.rank || 999))
      .slice(0, 3)

    const rankedScoredDecks = [...scoredDecks]
      .sort((a, b) => {
        if (a.rank && b.rank) return a.rank - b.rank
        if (a.rank && !b.rank) return -1
        if (!a.rank && b.rank) return 1
        return (b.average_score || 0) - (a.average_score || 0)
      })

    const scoreBarData = rankedScoredDecks
      .slice(0, 12)
      .map((deck) => ({
        name: compactLabel(deck.team_name, 18),
        fullName: deck.team_name,
        score: Number((deck.average_score || 0).toFixed(2)),
      }))

    const voteBarData = rankedScoredDecks
      .slice(0, 10)
      .map((deck) => ({
        name: compactLabel(deck.team_name, 16),
        fullName: deck.team_name,
        passVotes: deck.pass_votes,
        failVotes: deck.fail_votes,
      }))

    const statusPieData = [
      { name: 'Completed', value: payload.totals.completed, color: COLORS.accent },
      { name: 'Evaluating', value: payload.totals.evaluating, color: COLORS.primary },
      { name: 'Assigned', value: payload.totals.assigned, color: 'rgba(2,73,80,0.7)' },
      { name: 'Uploaded', value: payload.totals.uploaded, color: 'rgba(175,221,229,0.95)' },
      { name: 'Failed', value: payload.totals.failed, color: COLORS.dark },
    ].filter((item) => item.value > 0)

    let spreadAreaData: Array<{ bucket: string; decks: number }> = []
    if (scoredDecks.length > 0) {
      const values = scoredDecks.map((deck) => deck.average_score || 0)
      const minValue = Math.min(...values)
      const maxValue = Math.max(...values)
      const bucketCount = 5
      const span = maxValue - minValue
      const step = span === 0 ? 1 : span / bucketCount

      spreadAreaData = Array.from({ length: bucketCount }, (_, index) => {
        const start = minValue + index * step
        const end = index === bucketCount - 1 ? maxValue : minValue + (index + 1) * step
        const count = values.filter((value) =>
          index === bucketCount - 1 ? value <= end : value < end
        ).length

        return {
          bucket: `${start.toFixed(1)}-${end.toFixed(1)}`,
          decks: count,
        }
      })
    }

    return {
      avgScore,
      completedRate,
      passVoteRate,
      totalVotes,
      topDecks,
      scoreBarData,
      voteBarData,
      statusPieData,
      spreadAreaData,
    }
  }, [payload])

  const currentJudgeIds = useMemo(
    () => payload?.judges.map((judge) => judge.judge_id) || [],
    [payload?.judges]
  )

  const allSelectedJudgesTrackMatched = useMemo(
    () => selectedJudgeIds.every((judgeId) => trackMatchedJudgeIdSet.has(judgeId)),
    [selectedJudgeIds, trackMatchedJudgeIdSet]
  )

  const judgeSelectionChanged = useMemo(() => {
    if (selectedJudgeIds.length !== 3 || currentJudgeIds.length !== 3) return false
    if (!allSelectedJudgesTrackMatched) return false
    const selected = [...selectedJudgeIds].sort().join(',')
    const current = [...currentJudgeIds].sort().join(',')
    return selected !== current
  }, [selectedJudgeIds, currentJudgeIds, allSelectedJudgesTrackMatched])

  const runLocked = payload?.group.status === 'running'

  const handleRun = async (mode: RunMode, judgeIds?: string[]) => {
    setRunningMode(mode)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(judgeIds ? { judge_ids: judgeIds } : {}),
        }),
      })

      const runPayload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(runPayload.error || 'Failed to start evaluation')
      }

      toast.success(runPayload.message || 'Evaluation started')
      await loadGroup(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start evaluation'
      toast.error(message)
    } finally {
      setRunningMode(null)
    }
  }

  const handleExport = async (type: 'summary' | 'detailed') => {
    setExportingType(type)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/export?type=${type}`)
      if (!response.ok) {
        throw new Error('Failed to export CSV')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${payload?.group.name || 'comparison-group'}-${type}.csv`
      anchor.click()
      window.URL.revokeObjectURL(url)
      toast.success(`${type} CSV downloaded`)
    } catch (error) {
      console.error(error)
      toast.error('Export failed')
    } finally {
      setExportingType(null)
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((prev) => {
      if (!trackMatchedJudgeIdSet.has(judgeId)) {
        toast.error(`Judge must match ${payload?.group.track || 'selected'} track`)
        return prev
      }
      if (prev.includes(judgeId)) return prev.filter((id) => id !== judgeId)
      if (prev.length >= 3) {
        toast.error('You can select exactly 3 judges')
        return prev
      }
      return [...prev, judgeId]
    })
  }

  const setQueueStatus = (id: string, patch: Partial<UploadQueueItem>) => {
    setUploadQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeFiles(files)
    if (normalized.length === 0) {
      toast('Please select at least one PDF file')
      return
    }

    const existing = new Set(uploadQueue.map((item) => getFileFingerprint(item.file)))
    const uniqueToAdd = normalized.filter((item) => !existing.has(getFileFingerprint(item.file)))

    if (uniqueToAdd.length === 0) {
      toast('These file(s) are already in the queue')
      return
    }

    if (uniqueToAdd.length < normalized.length) {
      toast('Some duplicate files were skipped')
    }

    setUploadQueue((prev) => [...prev, ...uniqueToAdd])
  }

  const removeQueueItem = (id: string) => {
    setUploadQueue((prev) => prev.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setUploadQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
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

  const handleUploadExtraDecks = async () => {
    if (!payload) return

    if (uploadQueue.length === 0) {
      toast.error('Please add PDF files first')
      return
    }

    setUploadingDecks(true)
    try {
      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < uploadQueue.length; index += 1) {
        const item = uploadQueue[index]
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

          const fileName = `comparison-groups/${payload.group.group_id}/${teamId}-${item.version}-${Date.now()}-${index}.pdf`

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
              comparison_group_id: payload.group.group_id,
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

      if (successCount > 0) {
        toast.success(`Added ${successCount} deck${successCount > 1 ? 's' : ''} to group`)
      }

      await loadGroup(false)
    } finally {
      setUploadingDecks(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading comparison group...</div>
  }

  if (!payload) {
    return <div className="container mx-auto py-8">Comparison group not found.</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-7xl py-8 space-y-6">
        <Card className="border border-[#AFDDE5] shadow-sm">
          <CardContent className="p-6 space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-3xl font-bold" style={{ color: COLORS.dark }}>{payload.group.name}</h1>
                  <StatusPill status={payload.group.status} />
                </div>
                <p className="mt-2 text-sm text-gray-600">
                  Group ID: {payload.group.group_id} • Track: {payload.group.track} • Model: {payload.group.llm_provider}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Created: {new Date(payload.group.created_at).toLocaleString()}
                  {payload.group.completed_at ? ` • Last completed: ${new Date(payload.group.completed_at).toLocaleString()}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link href="/admin/comparison-groups">
                  <Button variant="outline" className="border-[#024950] text-[#024950]">Back to Groups</Button>
                </Link>
                <Button
                  variant="outline"
                  onClick={() => handleExport('summary')}
                  disabled={exportingType !== null}
                  className="border-[#024950] text-[#024950]"
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  {exportingType === 'summary' ? 'Exporting...' : 'Summary CSV'}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleExport('detailed')}
                  disabled={exportingType !== null}
                  className="border-[#024950] text-[#024950]"
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  {exportingType === 'detailed' ? 'Exporting...' : 'Detailed CSV'}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => handleRun('pending')}
                disabled={runningMode !== null || runLocked || payload.totals.total_decks === 0}
                className="text-white"
                style={{ backgroundColor: COLORS.primary }}
              >
                <PlayCircle className="h-4 w-4 mr-2" />
                {runningMode === 'pending' ? 'Starting...' : 'Evaluate Pending'}
              </Button>
              <Button
                onClick={() => handleRun('failed')}
                disabled={runningMode !== null || runLocked || payload.totals.failed === 0}
                className="text-white"
                style={{ backgroundColor: COLORS.accent }}
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                {runningMode === 'failed' ? 'Starting...' : 'Re-Evaluate Failed'}
              </Button>
              <Button
                onClick={() => handleRun('all')}
                disabled={runningMode !== null || runLocked || payload.totals.total_decks === 0}
                variant="outline"
                className="border-[#024950] text-[#024950]"
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                {runningMode === 'all' ? 'Starting...' : 'Re-Evaluate All'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <MetricCard label="Total Decks" value={payload.totals.total_decks} icon={<BarChart3 className="h-4 w-4" />} />
          <MetricCard label="Completed Rate" value={`${derived.completedRate}%`} icon={<Gauge className="h-4 w-4" />} />
          <MetricCard label="Group Avg Score" value={derived.avgScore} icon={<Activity className="h-4 w-4" />} />
          <MetricCard label="Pass Vote Rate" value={`${derived.passVoteRate}%`} icon={<Activity className="h-4 w-4" />} />
          <MetricCard label="Evaluations" value={payload.totals.total_evaluations} icon={<BarChart3 className="h-4 w-4" />} />
          <MetricCard label="Failed Decks" value={payload.totals.failed} icon={<RefreshCw className="h-4 w-4" />} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border border-[#AFDDE5] shadow-sm">
            <CardHeader>
              <CardTitle style={{ color: COLORS.dark }}>Average Score by Deck</CardTitle>
              <CardDescription>Top-ranked decks in this group.</CardDescription>
            </CardHeader>
            <CardContent>
              {derived.scoreBarData.length > 0 ? (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={derived.scoreBarData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis />
                    <Tooltip
                      formatter={(value, name) => {
                        if (name === 'score') return [`${value}`, 'Avg Score']
                        return [value, name]
                      }}
                      labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)}
                    />
                    <Bar dataKey="score" fill={COLORS.accent} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[260px] flex items-center justify-center text-sm text-gray-500">
                  No score data yet. Run evaluations to populate this chart.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border border-[#AFDDE5] shadow-sm">
            <CardHeader>
              <CardTitle style={{ color: COLORS.dark }}>Status Mix</CardTitle>
              <CardDescription>Deck pipeline distribution.</CardDescription>
            </CardHeader>
            <CardContent>
              {derived.statusPieData.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={derived.statusPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        dataKey="value"
                        nameKey="name"
                      >
                        {derived.statusPieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => [value, 'Decks']} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-2">
                    {derived.statusPieData.map((item) => (
                      <div key={item.name} className="flex items-center justify-between rounded-md border px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-sm">{item.name}</span>
                        </div>
                        <span className="text-sm font-semibold">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="h-[250px] flex items-center justify-center text-sm text-gray-500">
                  No status data yet.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border border-[#AFDDE5] shadow-sm">
            <CardHeader>
              <CardTitle style={{ color: COLORS.dark }}>Score Spread</CardTitle>
              <CardDescription>Deck count per score band.</CardDescription>
            </CardHeader>
            <CardContent>
              {derived.spreadAreaData.length > 0 ? (
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={derived.spreadAreaData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip formatter={(value) => [value, 'Decks']} />
                    <Area
                      type="monotone"
                      dataKey="decks"
                      stroke={COLORS.primary}
                      fill={COLORS.soft}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[240px] flex items-center justify-center text-sm text-gray-500">
                  No spread data yet.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border border-[#AFDDE5] shadow-sm">
            <CardHeader>
              <CardTitle style={{ color: COLORS.dark }}>Pass vs Fail Votes</CardTitle>
              <CardDescription>Total votes: {derived.totalVotes}</CardDescription>
            </CardHeader>
            <CardContent>
              {derived.voteBarData.length > 0 ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={derived.voteBarData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)} />
                    <Bar dataKey="passVotes" stackId="votes" fill={COLORS.accent} name="Pass" />
                    <Bar dataKey="failVotes" stackId="votes" fill={COLORS.soft} name="Fail" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[240px] flex items-center justify-center text-sm text-gray-500">
                  No vote data yet.
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="border border-[#AFDDE5] shadow-sm">
          <CardHeader>
            <CardTitle style={{ color: COLORS.dark }}>Top Deck Snapshot</CardTitle>
            <CardDescription>Quick comparison without opening every deck result.</CardDescription>
          </CardHeader>
          <CardContent>
            {derived.topDecks.length === 0 ? (
              <div className="text-sm text-gray-600">No ranked decks yet.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {derived.topDecks.map((deck) => (
                  <div key={deck.deck_id} className="rounded-lg border border-[#AFDDE5] p-4 bg-white">
                    <div className="flex items-center justify-between">
                      <Badge variant="outline">Rank #{deck.rank}</Badge>
                      <span className="text-sm font-semibold" style={{ color: COLORS.primary }}>
                        {deck.average_score ?? '-'}
                      </span>
                    </div>
                    <p className="mt-2 font-medium text-sm" title={deck.team_name}>{compactLabel(deck.team_name, 34)}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Votes: {deck.pass_votes} pass / {deck.fail_votes} fail • Evaluations: {deck.evaluations_count}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border border-[#AFDDE5] shadow-sm">
          <CardHeader>
            <CardTitle style={{ color: COLORS.dark }}>Ranking and Scores</CardTitle>
            <CardDescription>Full table with quick actions.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {payload.decks.length === 0 ? (
              <div className="px-6 py-8 text-sm text-gray-600">No decks in this group yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow style={{ backgroundColor: COLORS.primary }}>
                    <TableHead className="text-white">Rank</TableHead>
                    <TableHead className="text-white">Team</TableHead>
                    <TableHead className="text-white">Version</TableHead>
                    <TableHead className="text-white">Status</TableHead>
                    <TableHead className="text-white">Avg Score</TableHead>
                    <TableHead className="text-white">Pass/Fail</TableHead>
                    <TableHead className="text-white">Evaluations</TableHead>
                    <TableHead className="text-white">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payload.decks.map((deck) => (
                    <TableRow key={deck.deck_id}>
                      <TableCell>{deck.rank || '-'}</TableCell>
                      <TableCell className="font-medium" title={deck.team_name}>
                        {compactLabel(deck.team_name, 44)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{deck.version}</Badge>
                      </TableCell>
                      <TableCell>
                        <StatusPill status={deck.status} />
                      </TableCell>
                      <TableCell>{deck.average_score ?? '-'}</TableCell>
                      <TableCell>{deck.pass_votes}/{deck.fail_votes}</TableCell>
                      <TableCell>{deck.evaluations_count}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {deck.file_url && (
                            <a href={deck.file_url} target="_blank" rel="noreferrer">
                              <Button size="sm" variant="outline" className="border-[#024950] text-[#024950]">View PDF</Button>
                            </a>
                          )}
                          <Link href={`/decks/${deck.deck_id}/results`}>
                            <Button size="sm" className="text-white" style={{ backgroundColor: COLORS.accent }}>
                              Results
                            </Button>
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="border border-[#AFDDE5] shadow-sm">
          <CardHeader>
            <CardTitle style={{ color: COLORS.dark }}>Judge Panel and Re-Evaluation</CardTitle>
            <CardDescription>
              Select 3 judges for <span className="font-semibold">{payload.group.track}</span> and apply them while re-evaluating all decks.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {payload.judges.map((judge) => (
                <div key={judge.judge_id} className="rounded-md border border-[#AFDDE5] p-3 bg-white">
                  <div className="text-xs text-gray-500">{judge.panel_name}</div>
                  <div className="text-sm font-medium">{judge.name}</div>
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
                </div>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium" style={{ color: COLORS.dark }}>
                  Pick 3 judges for {payload.group.track} ({selectedJudgeIds.length}/3)
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedJudgeIds(currentJudgeIds)}
                  className="border-[#024950] text-[#024950]"
                >
                  Reset to Current Panel
                </Button>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Showing {trackMatchedJudges.length} judges tagged for {payload.group.track}.
              </p>
              <div className="mt-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-auto pr-1">
                {trackMatchedJudges.map((judge) => {
                  const selected = selectedJudgeIds.includes(judge.judge_id)
                  return (
                    <button
                      key={judge.judge_id}
                      type="button"
                      onClick={() => toggleJudge(judge.judge_id)}
                      className={`rounded-md border px-3 py-2 text-left transition-colors ${
                        selected
                          ? 'border-[#024950] bg-[#AFDDE5]/40'
                          : 'border-gray-200 bg-white hover:border-[#AFDDE5]'
                      }`}
                    >
                      <div className="text-sm font-medium">{judge.name}</div>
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
              {trackMatchedJudges.length === 0 && (
                <p className="mt-2 text-xs text-red-600">
                  No judges currently tagged for {payload.group.track}. Update judge track tags first.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedJudgeIds.map((judgeId, index) => {
                const judge = availableJudges.find((item) => item.judge_id === judgeId)
                return (
                  <span
                    key={judgeId}
                    className="inline-flex items-center rounded-full border border-[#024950]/30 bg-[#AFDDE5]/45 px-3 py-1 text-xs"
                    style={{ color: COLORS.dark }}
                  >
                    Panel {index + 1}: {judge?.name || judgeId}
                  </span>
                )
              })}
            </div>

            <Button
              onClick={() => handleRun('all', selectedJudgeIds)}
              disabled={
                runningMode !== null ||
                runLocked ||
                selectedJudgeIds.length !== 3 ||
                !allSelectedJudgesTrackMatched ||
                !judgeSelectionChanged
              }
              className="text-white"
              style={{ backgroundColor: COLORS.primary }}
            >
              <Users className="h-4 w-4 mr-2" />
              {runningMode === 'all' ? 'Starting...' : 'Apply Selected Judges + Re-Evaluate All'}
            </Button>
          </CardContent>
        </Card>

        <Card className="border border-[#AFDDE5] shadow-sm">
          <CardHeader>
            <CardTitle style={{ color: COLORS.dark }}>Add PDFs to This Group</CardTitle>
            <CardDescription>
              Add extra decks later without creating a new group. File names are used as team names.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(event) => handleFiles(event.target.files)}
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                variant="outline"
                className="border-[#024950] text-[#024950]"
              >
                <Upload className="h-4 w-4 mr-2" />
                Add PDF Files
              </Button>
              {uploadQueue.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearQueue}
                  className="border-[#024950] text-[#024950]"
                >
                  Clear Queue
                </Button>
              )}
              <Button
                type="button"
                onClick={handleUploadExtraDecks}
                disabled={uploadQueue.length === 0 || uploadingDecks}
                className="text-white"
                style={{ backgroundColor: COLORS.accent }}
              >
                {uploadingDecks ? 'Uploading...' : 'Upload to Group'}
              </Button>
            </div>

            {uploadQueue.length > 0 && (
              <div className="max-h-64 overflow-auto border rounded-md bg-white divide-y">
                {uploadQueue.map((item) => (
                  <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{item.file.name}</p>
                      <p className="text-xs text-gray-500">
                        Team: {item.teamNameGuess || 'Unknown'} • Version: {item.version}
                      </p>
                      {item.error && <p className="text-xs text-gray-600">{item.error}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill status={item.status} />
                      {!uploadingDecks && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-[#024950] text-[#024950]"
                          onClick={() => removeQueueItem(item.id)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string
  value: string | number
  icon: React.ReactNode
}) {
  return (
    <Card className="border border-[#AFDDE5] shadow-sm">
      <CardContent className="py-4 px-4">
        <div className="flex items-center justify-between text-gray-500">
          <span className="text-xs uppercase tracking-wide">{label}</span>
          {icon}
        </div>
        <p className="mt-2 text-2xl font-semibold" style={{ color: '#003135' }}>
          {value}
        </p>
      </CardContent>
    </Card>
  )
}
